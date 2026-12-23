import { z } from 'zod';

import { normalizeTransactionEncoding } from './file-transaction-encoding';
import { transactionCandidate } from './file-transaction-flat';
import { WORKSPACE_FILES_TOOL_NAME } from './runtime/runtime-protocol.constants';
import { isSafeRelativeWorkspacePath } from './workspace-path-policy';

import type { FollowedFile, FollowedLines } from './followed-file.types';

const rootKey = z.string().min(1).max(100);
const filePath = z.string().min(1).max(4_096).refine(isSafeRelativeWorkspacePath);
const lineNumber = z.number().int().min(1);

const callSchema = z.object({
  toolName: z.literal(WORKSPACE_FILES_TOOL_NAME),
  operation: z.string(),
  arguments: z.record(z.string(), z.unknown()),
});
const readSchema = z.object({
  rootKey,
  path: filePath,
  startLine: lineNumber.optional(),
  endLine: lineNumber.optional(),
});
const writeSchema = z.object({
  kind: z.enum(['create', 'update', 'patch']),
  rootKey,
  path: filePath,
  hunks: z.array(z.object({ after: z.string() })).optional(),
});
const moveSchema = z.object({
  kind: z.enum(['rename', 'copy']),
  rootKey,
  destination: filePath,
});
const transactionSchema = z.object({
  operations: z.tuple([z.union([writeSchema, moveSchema])]),
});

function readFile(args: Record<string, unknown>): FollowedFile | undefined {
  const parsed = readSchema.safeParse(args);
  if (!parsed.success) return undefined;
  const { startLine, endLine, path } = parsed.data;
  const file = { rootKey: parsed.data.rootKey, path };
  if (startLine === undefined && endLine === undefined) return file;
  const start = (startLine ?? 1) - 1;
  return { ...file, lines: { start, end: Math.max(start, (endLine ?? start + 1) - 1) } };
}

function changedFile(operation: string, args: Record<string, unknown>): FollowedFile | undefined {
  let candidate: unknown;
  try {
    candidate = normalizeTransactionEncoding(transactionCandidate(operation, args));
  } catch {
    // Malformed encoding: the tool refuses the same call, so there is nothing to show.
    return undefined;
  }
  const parsed = transactionSchema.safeParse(candidate);
  if (!parsed.success) return undefined;
  const [change] = parsed.data.operations;
  if ('destination' in change) return { rootKey: change.rootKey, path: change.destination };
  const written = change.hunks?.[0]?.after;
  return {
    rootKey: change.rootKey,
    path: change.path,
    ...(written === undefined || written.trim().length === 0 ? {} : { writtenText: written }),
  };
}

/**
 * The file a tool call reads or changes, or nothing.
 *
 * The invocation is what the model sent, so it is untrusted: only the shapes
 * the file tool itself accepts count, and a path that leaves the root or names
 * a credential file is dropped here. Deletes, folders, listings and binary
 * artifacts have no text to show.
 */
export function followedFile(invocation: unknown): FollowedFile | undefined {
  const call = callSchema.safeParse(invocation);
  if (!call.success) return undefined;
  const { operation, arguments: args } = call.data;
  return operation === 'read' ? readFile(args) : changedFile(operation, args);
}

function unixLines(text: string): string {
  return text.replaceAll('\r\n', '\n');
}

/** Where to look in the opened text, or nothing when the call did not say. */
export function followedLines(text: string, file: FollowedFile): FollowedLines | undefined {
  const document = unixLines(text);
  const last = document.split('\n').length - 1;
  if (file.lines !== undefined) {
    return { start: Math.min(file.lines.start, last), end: Math.min(file.lines.end, last) };
  }
  if (file.writtenText === undefined) return undefined;
  const written = unixLines(file.writtenText).replace(/\n$/u, '');
  const index = document.indexOf(written);
  if (index < 0) return undefined;
  const start = document.slice(0, index).split('\n').length - 1;
  return { start, end: start + written.split('\n').length - 1 };
}
