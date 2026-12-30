import * as vscode from 'vscode';
import { z } from 'zod';

import { FORMATTED_NOTE } from '../core/after-edit-checks.constants';
import { deliveredArtifactsFromReceipt } from '../core/delivered-artifact';
import { unreadableReadMessage } from '../core/document-read-format';
import { leaseOperations } from '../core/file-lease';
import { fileTransactionSchema, type FileTransaction } from '../core/file-transaction';
import { normalizeTransactionEncoding } from '../core/file-transaction-encoding';
import {
  isMissingPathError,
  missingTransactionMessage,
  transactionCandidate,
  withTransactionDefaults,
} from '../core/file-transaction-flat';
import { reviewerNote, settleTransaction } from '../core/reviewed-transaction';
import {
  MAX_RUNTIME_JSON_ENTRIES,
  MAX_RUNTIME_JSON_STRING_LENGTH,
} from '../core/runtime/runtime-json-value';
import { runtimeToolInputSchemas } from '../core/runtime/runtime-tool-input-schemas';
import { searchWith } from '../core/time-limited';
import { DEFAULT_TOOL_LIMITS } from '../core/tool-limits';
import {
  isSafeToolDirectoryPath,
  isSafeToolWorkspacePath,
  normalizeWorkspaceDirectoryPath,
} from '../core/workspace-path-policy';
import {
  compileSearchMatcher,
  matchesFileTypes,
  resolveFileTypeExtensions,
} from '../core/workspace-search-query';

import { searchableFiles } from './search-link-target';
import { readDocumentOrMedia } from './vscode-filesystem-binary-read';
import {
  assertAllOperationsMatch,
  assertNoDuplicatePaths,
  assertOperationCount,
  assertUpdatesCarryReadHash,
} from './vscode-filesystem-mutation-guards';
import { editorPrivateGuard } from './vscode-private-files';
import { findFilesWithin, readFilesWithin } from './workspace-file-scan';
import { workspaceSearchPartialNote } from './workspace-scan.constants';
import { fileMatches, patternForTypes } from './workspace-search-matches';

import type { PdfTextPort } from '../backend/pdf-text-client';
import type { DeliveredArtifact } from '../core/delivered-artifact';
import type { FileLeaseService } from '../core/file-lease';
import type { ReviewedChangeSource } from '../core/reviewed-transaction.types';
import type { ToolDefinition, ToolInvocation } from '../core/runtime/runtime-tool-contracts';
import type { ToolLimitValues } from '../core/tool-limits.types';
import type {
  FileTransactionPreview,
  FileTransactionService,
} from '../services/file-transaction-service';
import type {
  RuntimeToolExecutionOutput,
  RuntimeToolExecutorPort,
} from '../services/runtime-tool-dispatcher';
import type { VscodeFileTransactionAdapter } from './vscode-file-transaction-adapter';
import type { SearchHit } from './vscode-filesystem-tool-executor.types';

// The refine used to fail with zod's bare "Invalid input", which reached the
// model as its whole explanation. A model holding a perfectly valid path was
// told the path was invalid, so it resubmitted the same path until the budget
// ran out — 38 times, in the run that surfaced this. Say what the rule is.
const relativePath = z
  .string()
  .max(4_096)
  .refine(
    isSafeToolWorkspacePath,
    'Path was refused by workspace policy: it must be relative to the workspace root and must not name a credential-shaped file (for example .env, passwords.txt, id_rsa)',
  );
// Enumeration is the one place the workspace root is a legitimate target, and
// the only way an agent can discover anything before it knows a subdirectory
// name. Root spellings are folded to the empty relative path here so the rest
// of the pipeline sees one canonical value.
const directoryPath = z
  .string()
  .max(4_096)
  .refine(isSafeToolDirectoryPath)
  .transform(normalizeWorkspaceDirectoryPath);
const rootKey = z.string().min(1).max(100);
// A read used to default to 262_144 bytes while the Runtime V2 JSON contract
// caps any single string at MAX_RUNTIME_JSON_STRING_LENGTH (65_536). Reading a
// large file therefore produced a structurally invalid result and came back as
// TOOL_OUTPUT_INVALID — and since `patch` needs the sha256 from a successful
// read, files above the cap could never be edited at all. Every locale file in
// the ClawAI monorepo is over 200 kB, so i18n was unreachable. The ceiling now
// matches the contract, and an oversized range is paged instead of failed.
const MAX_READ_BYTES = MAX_RUNTIME_JSON_STRING_LENGTH;
const readSchema = z
  .object({
    rootKey,
    path: relativePath,
    startLine: z.number().int().min(1).default(1),
    endLine: z.number().int().min(1).max(100_000).optional(),
    maxBytes: z.number().int().min(1).max(MAX_READ_BYTES).default(MAX_READ_BYTES),
    // Deliberately absent from the tool description, whose budget is spent.
    // A PDF read with no range answers with totalPages and nextPage, so the
    // model learns this argument from the one result where it needs it.
    pages: z
      .object({
        from: z.number().int().min(1).max(10_000),
        to: z.number().int().min(1).max(10_000),
      })
      .strict()
      .optional(),
  })
  // Read-only, so unknown keys are stripped rather than refused: models send
  // fields that belong to another operation (for example transaction with a
  // search). Every schema used by a write or a delete stays strict.
  .strip();
// Only stat uses this schema, so it is read-only and strips unknown keys too.
const pathSchema = z.object({ rootKey, path: relativePath }).strip();
const listSchema = z
  .object({
    rootKey,
    path: directoryPath,
    cursor: z.number().int().nonnegative().default(0),
    limit: z.number().int().min(1).max(MAX_RUNTIME_JSON_ENTRIES).default(MAX_RUNTIME_JSON_ENTRIES),
  })
  .strip();
const globSchema = z
  .object({
    rootKey,
    // The folder to look in. Models pass it on their own, and refusing it left them only whole-workspace searches.
    path: directoryPath.default(''),
    pattern: z.string().min(1).max(1_000),
    maxResults: z
      .number()
      .int()
      .min(1)
      .max(MAX_RUNTIME_JSON_ENTRIES)
      .default(MAX_RUNTIME_JSON_ENTRIES),
  })
  .strip();
/**
 * `search` is keyed by its `query`; the glob only narrows where to look.
 *
 * It used to inherit `pattern` from `globSchema` as REQUIRED, so a model that
 * asked the obvious question — search the workspace for this string — sent
 * `{rootKey, query}` and got back a raw zod "expected string, received
 * undefined" naming a `pattern` field it had no reason to know about. The
 * description had no room left to document it (39 characters under a cap whose
 * overflow kills the whole run), and a model cannot guess an argument that is
 * never mentioned. A live mission burned ten consecutive search calls on this
 * and fell back to reading files one by one.
 *
 * Defaulting to the whole workspace makes the required form the natural one.
 * `findFiles` is already bounded by `maxResults`, so the default cannot be
 * more expensive than the cap the caller already accepted.
 */
const searchSchema = globSchema.extend({
  query: z.string().min(1).max(10_000),
  pattern: z.string().min(1).max(1_000).default('**/*'),
  regex: z.boolean().default(false),
  ignoreCase: z.boolean().default(false),
  // Capped low deliberately: three lines either side is usually enough to
  // judge a match, and the result cap is shared, so generous context spends
  // the answer on fewer matches.
  contextLines: z.number().int().min(0).max(10).default(0),
  // A pattern that spans lines answers a question a per-line search cannot:
  // "where is this signature", not "which lines mention this word".
  multiline: z.boolean().default(false),
  // Named languages, or bare extensions. Scoping by type is what makes a
  // common word searchable at all in a repository that also carries a lockfile.
  fileTypes: z.array(z.string().min(1).max(20)).max(20).default([]),
});

export const workspaceFilesystemToolDefinition: ToolDefinition = {
  schemaVersion: '2.0',
  name: 'workspace.files',
  version: '2.0.0',
  // The description is the ONLY guidance the model gets about these arguments:
  // the catalog it receives carries name, operations, targetIds and a bare
  // input shape, while the capability manifest that knows the real roots is
  // sent to the backend as a hash. Without the convention spelled out here a
  // model has to guess `rootKey`, and the natural guesses — "workspace",
  // "root", an absolute path — all resolve to nothing, so every single
  // invocation failed before touching the disk.
  description:
    'Bounded workspace discovery, reads, and transactional mutation. rootKey is "workspace-1" ' +
    'for the first folder, "workspace-2" for the next. Paths are ' +
    'relative. List the root with path "". List/glob/search return at most 100 results; narrow ' +
    'truncated results. After one targeted search and read, act; do not rediscover unchanged files. ' +
    'SEARCH matches a literal query by default; pass regex:true for a JavaScript pattern and ' +
    'ignoreCase:true to fold case, and contextLines:N for N lines either side. ' +
    'multiline:true spans lines; fileTypes:["ts"] scopes by language; path:"src" scopes both. ' +
    'scannedFiles counts reads; build output is skipped. ' +
    'Only treat an empty result as absence when truncated is false. ' +
    // Writing was undiscoverable: every mutation goes through a nested
    // transaction whose shape the catalog reports as an empty object, so a
    // model had to guess it and no model ever did. Spelling it out here is the
    // only channel that reaches the model, exactly as with rootKey.
    //
    // Documenting only create and update left the same hole for the other five
    // kinds. A live mission tried to patch a file three times — as
    // "content":"PATCH\n@@ …", as "patch":"@@ …", then as "content":"@@ …" —
    // because nothing said patch takes exact hunks rather than a unified diff.
    // Every attempt failed, and the model fell back to rewriting the whole file
    // with update, which silently deleted about forty comments it never saw.
    // Every advertised kind now carries its shape.
    // Every sentence here competes for the same 2000-character budget that both
    // sides of the wire enforce, and exceeding it fails the whole run-start
    // request with nothing naming the field. Keep additions terse.
    'WRITE arguments: {"transaction":{"transactionId":"<id>","summary":"<why>",' +
    '"operations":[<op>,...]}}. beforeHash is the read "sha256:<hex>". Use contentLines ' +
    'instead of content and beforeLines/afterLines for hunks; each array item is one line. Kinds: ' +
    'create/update {kind,rootKey,path,contentLines,beforeHash}; beforeHash null only for create; ' +
    'update replaces the whole file. patch {kind,rootKey,path,beforeHash,hunks:' +
    '[{beforeLines,afterLines}]} is exact replacement, not a diff; before must occur exactly once. ' +
    'rename/copy add destination; delete needs beforeHash; mkdir takes path only; artifact ' +
    'adds mimeType,sizeBytes,contentHash,provenance,contentBase64. ' +
    'Many files of one kind per call: all or nothing. For source containing braces, quotes or backslashes, use ' +
    'contentBase64/beforeBase64/afterBase64. One form per field. ' +
    'READ returns PDF/Office text and a billed transcript for audio/video.',
  operations: [
    'stat',
    'list',
    'glob',
    'search',
    'read',
    'binary-metadata',
    'create',
    'update',
    'patch',
    'rename',
    'copy',
    'delete',
    'mkdir',
    'artifact',
  ],
  riskClasses: ['inspect', 'workspace-write', 'external-write', 'destructive'],
  targetIds: ['target:workspace'],
  inputSchema: runtimeToolInputSchemas.files,
};

/**
 * The transaction a file call asks for, checked and normalized. A private file
 * is not opened, changed, moved or copied, and nothing is copied into one.
 */
export function toolTransaction(
  invocation: ToolInvocation,
  adapter: Pick<VscodeFileTransactionAdapter, 'rootUri'>,
): FileTransaction {
  // Count the operations BEFORE the schema runs. A model that sent four
  // creates in one transaction used to get back a per-operation Zod failure
  // ("operations[3].beforeHash: expected string, received undefined") and
  // would then try to invent a hash for a file that did not exist yet,
  // burning its whole turn budget without ever learning the real rule.
  const candidate = transactionCandidate(invocation.operation, invocation.arguments);
  if (candidate === undefined) throw new Error(missingTransactionMessage(invocation.operation));
  assertOperationCount(candidate);
  assertUpdatesCarryReadHash(candidate);
  const transaction = fileTransactionSchema.parse(
    normalizeTransactionEncoding(withTransactionDefaults(candidate, invocation.operation)),
  );
  assertAllOperationsMatch(transaction, invocation.operation);
  assertNoDuplicatePaths(transaction);
  // A private file is not opened, changed, moved or copied, and nothing is copied into one.
  for (const step of transaction.operations) {
    const guard = editorPrivateGuard(adapter.rootUri(step.rootKey), 'tool');
    guard.assertAllowed(step.path);
    if ('destination' in step) guard.assertAllowed(step.destination);
  }
  return transaction;
}

/** Where delivered artifacts are recorded so something can offer to open them. */
export interface DeliveredArtifactSink {
  record(delivered: readonly DeliveredArtifact[]): unknown;
}

export class VscodeFilesystemToolExecutor implements RuntimeToolExecutorPort {
  constructor(
    private readonly adapter: VscodeFileTransactionAdapter,
    private readonly transactions: FileTransactionService,
    private readonly artifacts: DeliveredArtifactSink,
    // Optional so a host without a backend still reads text files; a PDF read
    // there says why it cannot rather than calling the bytes "not UTF-8".
    private readonly pdfText?: PdfTextPort,
    // Read at each call so a changed setting applies to the next one.
    private readonly limits: () => ToolLimitValues = () => DEFAULT_TOOL_LIMITS,
    // Several conversations can run in one window; a file one is changing is not another's to change.
    private readonly leases?: FileLeaseService,
    // Holds what the reviewer changed on the approval card.
    private readonly reviews?: ReviewedChangeSource,
    // What written rules keep out of search results; read at each call.
    private readonly hiddenPaths?: () => Promise<(path: string) => boolean>,
  ) {}

  /** The read-only operations; undefined for one that changes files. */
  private inspect(
    invocation: ToolInvocation,
    signal: AbortSignal | undefined,
  ): Promise<RuntimeToolExecutionOutput> | undefined {
    if (invocation.operation === 'read') return this.read(invocation.arguments, signal);
    if (invocation.operation === 'stat' || invocation.operation === 'binary-metadata')
      return this.stat(invocation.arguments);
    if (invocation.operation === 'list') return this.list(invocation.arguments);
    if (invocation.operation === 'glob') return this.glob(invocation.arguments, signal);
    if (invocation.operation === 'search') return this.search(invocation.arguments, signal);
    return undefined;
  }

  /** The prepared write, refused when it breaks a limit set in the user's request. */
  private async previewWithinRequest(
    runId: string,
    transaction: FileTransaction,
    signal: AbortSignal | undefined,
  ): Promise<FileTransactionPreview> {
    const preview = await this.transactions.preview(transaction, signal);
    this.reviews?.assertWithinRequest?.(runId, preview.prepared);
    return preview;
  }

  async execute(
    invocation: ToolInvocation,
    signal?: AbortSignal,
  ): Promise<RuntimeToolExecutionOutput> {
    if (invocation.toolName !== workspaceFilesystemToolDefinition.name)
      throw new Error('Unknown filesystem tool');
    signal?.throwIfAborted();
    const reading = this.inspect(invocation, signal);
    if (reading !== undefined) return reading;
    // What the reviewer changed or refused on the approval card, if anything.
    const reviewed = this.reviews?.take(invocation.invocationId);
    const transaction = settleTransaction(toolTransaction(invocation, this.adapter), reviewed);
    const refusal =
      this.leases === undefined
        ? undefined
        : leaseOperations(this.leases, invocation.runId, transaction.operations);
    if (refusal !== undefined) throw new Error(refusal);
    const watch = await this.transactions.watch(transaction.operations, invocation.runId, signal);
    const preview = await this.previewWithinRequest(invocation.runId, transaction, signal);
    const receipt = await this.transactions.apply(preview, signal, { format: true });
    // An artifact is written for the user, not for the tree. Recording it here
    // is what turns a file nobody was told about into one the Artifacts view
    // can open.
    this.artifacts.record(
      deliveredArtifactsFromReceipt(receipt, (rootKey, path) =>
        this.resolveArtifactPath(rootKey, path),
      ),
    );
    const afterEdit = await watch?.finish(signal);
    return {
      structured: {
        receipt,
        ...(receipt.formatted === undefined ? {} : { formatNote: FORMATTED_NOTE }),
        ...(reviewed === undefined ? {} : { reviewerNote: reviewerNote(reviewed) }),
        ...(afterEdit === undefined ? {} : { afterEdit }),
      },
    };
  }

  /**
   * Resolves an artifact to an absolute path, or to nothing.
   *
   * A root that no longer resolves is not an error here: the artifact was
   * written, the transaction succeeded, and the only thing lost is the ability
   * to offer a link to it.
   */
  private resolveArtifactPath(rootKey: string, path: string): string | undefined {
    try {
      return vscode.Uri.joinPath(this.adapter.workspaceRootUri(rootKey), path).fsPath;
    } catch {
      return undefined;
    }
  }

  private async read(
    candidate: unknown,
    signal?: AbortSignal,
  ): Promise<RuntimeToolExecutionOutput> {
    const input = readSchema.parse(candidate);
    editorPrivateGuard(this.adapter.rootUri(input.rootKey), 'tool').assertAllowed(input.path);
    const operation = {
      kind: 'update' as const,
      rootKey: input.rootKey,
      path: input.path,
      content: '',
      beforeHash: null,
    };
    const snapshot = await this.adapter.snapshot(operation);
    // "Requested file is not readable text" used to cover all three of these.
    // A model told a file it had just created was "not readable text" kept
    // probing it instead of moving on, so each case now says which one it is.
    if (snapshot.kind === 'missing') {
      throw new Error(`No such file: ${input.path}`);
    }
    if (snapshot.kind === 'directory') {
      throw new Error(`${input.path} is a directory - use the list operation`);
    }
    const binary = await readDocumentOrMedia(this.pdfText, input, snapshot.bytes, signal);
    if (binary !== undefined) return binary;
    if (snapshot.text === undefined) {
      throw new Error(unreadableReadMessage(input.path));
    }
    const lines = snapshot.text.split(/\r?\n/u);
    const totalLines = lines.length;
    const end = Math.min(input.endLine ?? totalLines, totalLines);
    const encoder = new TextEncoder();
    const window = lines.slice(input.startLine - 1, end);
    const selected = window.join('\n');
    // Truncate on a LINE boundary. Cutting mid-line handed the model a partial
    // line it would then use as a patch anchor, which could never match.
    let deliveredEndLine = end;
    let bounded = selected;
    if (encoder.encode(selected).byteLength > input.maxBytes) {
      let taken = '';
      let line = input.startLine;
      for (const candidateLine of window) {
        const next = taken.length === 0 ? candidateLine : `${taken}\n${candidateLine}`;
        if (encoder.encode(next).byteLength > input.maxBytes) break;
        taken = next;
        line += 1;
      }
      bounded = taken;
      deliveredEndLine = Math.max(input.startLine, line - 1);
    }
    const truncated = deliveredEndLine < end;
    return {
      structured: {
        path: input.path,
        startLine: input.startLine,
        endLine: deliveredEndLine,
        content: bounded,
        truncated,
        // The WHOLE-FILE hash, even for a partial read, so a ranged read still
        // produces a valid `beforeHash` for a patch.
        hash: snapshot.hash,
        totalLines,
        ...(truncated ? { nextStartLine: deliveredEndLine + 1 } : {}),
      },
    };
  }

  private async stat(candidate: unknown): Promise<RuntimeToolExecutionOutput> {
    const input = pathSchema.parse(candidate);
    editorPrivateGuard(this.adapter.rootUri(input.rootKey), 'tool').assertAllowed(input.path);
    const operation = {
      kind: 'update' as const,
      rootKey: input.rootKey,
      path: input.path,
      content: '',
      beforeHash: null,
    };
    const snapshot = await this.adapter.snapshot(operation);
    return {
      structured: {
        path: input.path,
        kind: snapshot.kind,
        hash: snapshot.hash,
        sizeBytes: snapshot.bytes?.byteLength ?? 0,
        binary: snapshot.kind === 'file' && snapshot.text === undefined,
      },
    };
  }

  private async list(candidate: unknown): Promise<RuntimeToolExecutionOutput> {
    const input = listSchema.parse(candidate);
    const guard = editorPrivateGuard(this.adapter.rootUri(input.rootKey), 'tool');
    guard.assertAllowed(input.path, true);
    const uri = await this.adapter.uriFor(input.rootKey, input.path);
    let entries: [string, vscode.FileType][];
    try {
      entries = await vscode.workspace.fs.readDirectory(uri);
    } catch (error: unknown) {
      // A folder that does not exist yet is an ordinary answer for a model that
      // is about to create it. The raw error named the machine's absolute path
      // and read like a tool crash.
      if (!isMissingPathError(error)) throw error;
      return {
        structured: {
          exists: false,
          path: input.path,
          entries: [],
          nextCursor: null,
          total: 0,
          note: 'That folder does not exist yet. Create it with a write operation, or write a file inside it (parent folders are created).',
        },
      };
    }
    // Private files and folders are not named, and are not counted.
    const shown = entries.filter(
      ([name, type]) =>
        guard.exclusionOf(`${input.path}/${name}`, type === vscode.FileType.Directory) ===
        undefined,
    );
    const page = shown.slice(input.cursor, input.cursor + input.limit);
    return {
      structured: {
        entries: page.map(([name, type]) => ({ name, type })),
        nextCursor: input.cursor + page.length < shown.length ? input.cursor + page.length : null,
        total: shown.length,
      },
    };
  }

  /** The files a glob or search may look at, below `path` when one is given; a file path is itself. */
  private async candidates(
    input: { readonly path: string; readonly pattern: string; readonly rootKey: string },
    maxResults: number,
    deadlineAt: number,
    signal: AbortSignal | undefined,
    timeLimitMs: number,
  ): Promise<vscode.Uri[]> {
    if (input.path === '') {
      const root = this.adapter.rootUri(input.rootKey);
      const pattern = new vscode.RelativePattern(root, input.pattern);
      return findFilesWithin(pattern, maxResults, deadlineAt, signal, timeLimitMs);
    }
    editorPrivateGuard(this.adapter.rootUri(input.rootKey), 'tool').assertAllowed(input.path, true);
    const base = await this.adapter.uriFor(input.rootKey, input.path);
    let type: vscode.FileType;
    try {
      type = (await vscode.workspace.fs.stat(base)).type;
    } catch (error: unknown) {
      if (isMissingPathError(error)) throw new Error(`No such folder: ${input.path}`);
      throw error;
    }
    if ((type & vscode.FileType.Directory) === 0) return [base];
    const pattern = new vscode.RelativePattern(base, input.pattern);
    return findFilesWithin(pattern, maxResults, deadlineAt, signal, timeLimitMs);
  }

  private async glob(
    candidate: unknown,
    signal?: AbortSignal,
  ): Promise<RuntimeToolExecutionOutput> {
    const input = globSchema.parse(candidate);
    const root = this.adapter.rootUri(input.rootKey);
    // Build and dependency output used to fill the answer. `findFiles` does not
    // read `.gitignore`, so a bare `**/*.ts` returned the first hundred paths
    // the walker happened to reach — on this repository, files under
    // `.worktrees/`, which holds a checkout per in-flight branch. The exclusion
    // that fixed the intelligence index never reached the tool the model calls.
    const limits = this.limits();
    const matches = await this.candidates(
      input,
      input.maxResults,
      Date.now() + limits.searchTimeoutMs,
      signal,
      limits.searchTimeoutMs,
    );
    const guard = editorPrivateGuard(root, 'tool');
    const searchable = await searchableFiles(
      matches.slice(0, input.maxResults),
      root,
      guard,
      this.hiddenPaths,
    );
    const boundedMatches = searchable
      .map((uri) => vscode.workspace.asRelativePath(uri, false))
      .filter((relative) => guard.exclusionOf(relative) === undefined);
    return {
      structured: {
        paths: boundedMatches,
        truncated: matches.length >= input.maxResults,
      },
    };
  }

  private async search(
    candidate: unknown,
    signal?: AbortSignal,
  ): Promise<RuntimeToolExecutionOutput> {
    const input = searchSchema.parse(candidate);
    const matcher = compileSearchMatcher(
      input.query,
      input.regex,
      input.ignoreCase,
      input.multiline,
    );
    const extensions = resolveFileTypeExtensions(input.fileTypes);
    const guard = editorPrivateGuard(this.adapter.rootUri(input.rootKey), 'tool');
    const limits = this.limits();
    const deadlineAt = Date.now() + limits.searchTimeoutMs;
    const files = await this.candidates(
      { ...input, pattern: patternForTypes(input.pattern, extensions) },
      limits.searchMaxFiles,
      deadlineAt,
      signal,
      limits.searchTimeoutMs,
    );
    const candidateSetTruncated = files.length >= limits.searchMaxFiles;
    // The caller's own pattern is never rewritten, so its files are filtered here.
    // A private file is never opened, so no line of it can reach an answer.
    const readable = (
      await searchableFiles(files, this.adapter.rootUri(input.rootKey), guard, this.hiddenPaths)
    ).filter(
      (uri) =>
        matchesFileTypes(uri.path, extensions) &&
        guard.exclusionOf(vscode.workspace.asRelativePath(uri, false)) === undefined,
    );
    const results: SearchHit[] = [];
    let scannedFiles = 0;
    let scannedBytes = 0;
    let budgetExhausted = false;
    const outOfTime = await readFilesWithin(readable, deadlineAt, signal, (uri, bytes) => {
      scannedBytes += bytes.byteLength;
      let text: string | undefined;
      try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      } catch {
        // Binary: it was opened, so its bytes count, but the query could not have matched it.
      }
      if (text !== undefined) {
        const body = text;
        scannedFiles += 1;
        const relative = vscode.workspace.asRelativePath(uri, false);
        // The model wrote the pattern: without a limit it could freeze the whole editor.
        const found = searchWith(input.regex, () =>
          fileMatches(body, matcher, relative, input.multiline, input.contextLines),
        );
        results.push(...found.slice(0, input.maxResults - results.length));
      }
      budgetExhausted = scannedBytes >= limits.searchMaxBytes;
      return !budgetExhausted && results.length < input.maxResults;
    });
    return {
      structured: {
        results,
        scannedFiles,
        // Several things end a search early, and the model has to be able to
        // tell "no matches here" from "stopped looking". Absence is only
        // evidence when this is false.
        truncated:
          candidateSetTruncated ||
          budgetExhausted ||
          outOfTime ||
          results.length >= input.maxResults,
        ...(outOfTime ? { note: workspaceSearchPartialNote(limits.searchTimeoutSeconds) } : {}),
      },
    };
  }
}
