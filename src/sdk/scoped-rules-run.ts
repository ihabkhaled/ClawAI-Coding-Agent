import { parseFileRangeReference } from '../core/file-range-reference';
import { trimEnds, trimTrailing } from '../core/trim-characters';
import { isSafeRelativeWorkspacePath, normalizeWorkspacePath } from '../core/workspace-path-policy';

import { ScopedRuleLibrary } from './scoped-rules-read';
import { selectScopedRules } from './scoped-rules-select';
import {
  SCOPED_RULES_IGNORED_OPERATIONS,
  SCOPED_RULES_MAX_CHARS,
  SCOPED_RULES_MAX_LOOKUPS,
  SCOPED_RULES_MAX_TARGETS,
  SCOPED_RULES_REQUEST_CHARS,
  SCOPED_RULES_RESULT_FIELD,
  SCOPED_RULES_RUN_CHARS,
} from './scoped-rules.constants';

import type { AgentToolCall, AgentToolkit } from './agent-sdk.types';
import type { ScopedRuleOptions, ScopedRuleSelection } from './scoped-rules.types';

const NOTHING: ReadonlySet<string> = new Set();
/** Quotes and brackets a file name is wrapped in, and punctuation beside it. */
const WRAPPERS = '`\'"()[]<>{},;!?*';
const FILE_EXTENSION = /\.[A-Za-z0-9]{1,12}$/u;

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The path in the form rules are matched against, or nothing when it may not be used. */
function workspacePath(value: unknown): string | undefined {
  if (typeof value !== 'string' || !isSafeRelativeWorkspacePath(value)) return undefined;
  return normalizeWorkspacePath(value);
}

function workspacePaths(values: readonly unknown[]): string[] {
  return values.map(workspacePath).filter((file): file is string => file !== undefined);
}

/** The file one word of a request may name, and whether the user clearly meant a file. */
function namedFile(word: string): { readonly file: string; readonly certain: boolean } | undefined {
  const bare = trimEnds(trimTrailing(word, `${WRAPPERS}.:`), WRAPPERS);
  const mention = bare.startsWith('@');
  const file = workspacePath(
    parseFileRangeReference(bare)?.path ?? (mention ? bare.slice(1) : bare),
  );
  if (file === undefined || (!mention && !FILE_EXTENSION.test(file))) return undefined;
  return { file, certain: mention || file.includes('/') };
}

/**
 * The workspace files a request names: `@file`, `folder/file.ext`, `file.ext:3-9`
 * and a plain `file.ext` that exists.
 *
 * A file that is still to be written counts when it is named with its folder,
 * because the rules for it are wanted before it exists.
 */
export function filesNamedIn(request: string, exists: (path: string) => boolean): string[] {
  const files = new Set<string>();
  let lookups = 0;
  for (const word of request.slice(0, SCOPED_RULES_REQUEST_CHARS).split(/\s+/u)) {
    if (files.size >= SCOPED_RULES_MAX_TARGETS) break;
    const named = namedFile(word);
    if (named === undefined || files.has(named.file)) continue;
    if (!named.certain) {
      lookups += 1;
      if (lookups > SCOPED_RULES_MAX_LOOKUPS || !exists(named.file)) continue;
    }
    files.add(named.file);
  }
  return [...files];
}

/** The operations of a file transaction, which each name their own file. */
function transactionOperations(transaction: unknown): readonly unknown[] {
  if (!isRecord(transaction)) return [];
  const { operations } = transaction;
  return Array.isArray(operations) ? (operations as readonly unknown[]) : [];
}

/** The workspace files a tool call reads or changes. */
export function filesOfToolCall(call: AgentToolCall, rootKeys?: ReadonlySet<string>): string[] {
  if (!call.toolName.startsWith('workspace.')) return [];
  if (SCOPED_RULES_IGNORED_OPERATIONS.has(call.operation)) return [];
  const records = [call.arguments, ...transactionOperations(call.arguments.transaction)];
  return records.filter(isRecord).flatMap((record) => {
    const { rootKey } = record;
    if (rootKeys !== undefined && typeof rootKey === 'string' && !rootKeys.has(rootKey)) return [];
    return workspacePaths([record.path, record.to, record.destination]);
  });
}

/** What the rules of a workspace say about these files, for showing to the user. */
export function explainScopedRules(
  workspace: string,
  files: readonly string[],
  options: ScopedRuleOptions = {},
): ScopedRuleSelection {
  const targets = workspacePaths(files);
  return selectScopedRules({
    rules: new ScopedRuleLibrary(workspace, options.sources ?? 'all').rulesFor(targets),
    files: targets,
    disabled: options.disabled ?? NOTHING,
    maxChars: SCOPED_RULES_MAX_CHARS,
  });
}

/**
 * The scoped rules of one conversation: some go in front of the request, and
 * the rest follow the first tool result that touches a file they are for.
 *
 * Each rule text is sent once. Everything here is repository text, so it is
 * only ever added to what the model reads: no tool, permission, command, hook
 * or model is taken from it.
 */
export class ScopedRulesRun {
  private library: ScopedRuleLibrary;
  private readonly sent = new Set<string>();
  private readonly touched = new Set<string>();
  private room = SCOPED_RULES_RUN_CHARS;

  constructor(
    private readonly workspace: string,
    private readonly options: ScopedRuleOptions = {},
  ) {
    this.library = this.open();
  }

  /**
   * Rules for the files a request names and the files already open. The rule
   * files are read afresh. `prompt` is what the rules will be put in front of:
   * a rule it already contains is left out.
   */
  forPrompt(request: string, openFiles: readonly string[], prompt = request): string {
    this.library = this.open();
    this.touched.clear();
    this.room = SCOPED_RULES_RUN_CHARS;
    const named = filesNamedIn(request, (file) => this.library.has(file));
    return this.take([...new Set([...named, ...workspacePaths(openFiles)])], prompt);
  }

  /** Rules for the files a finished tool call touched that no earlier step did. */
  forToolCall(call: AgentToolCall): string {
    const files = new Set(filesOfToolCall(call, this.options.rootKeys));
    const fresh = [...files].filter((file) => !this.touched.has(file));
    return fresh.length === 0 ? '' : this.take(fresh, '');
  }

  private open(): ScopedRuleLibrary {
    return new ScopedRuleLibrary(this.workspace, this.options.sources ?? 'all');
  }

  private take(files: readonly string[], prompt: string): string {
    const targets = files.slice(0, SCOPED_RULES_MAX_TARGETS);
    for (const file of targets) this.touched.add(file);
    const selection = selectScopedRules({
      rules: this.library.rulesFor(targets),
      files: targets,
      disabled: this.options.disabled ?? NOTHING,
      maxChars: Math.min(SCOPED_RULES_MAX_CHARS, this.room),
      isKnown: (fingerprint, text) => this.sent.has(fingerprint) || prompt.includes(text),
    });
    this.room -= selection.text.length;
    for (const fingerprint of selection.fingerprints) this.sent.add(fingerprint);
    return selection.text;
  }
}

/** The prompt with the rules for its request in front, or unchanged when none apply. */
export function promptWithScopedRules(
  rules: ScopedRulesRun | undefined,
  request: string,
  prompt: string,
): string {
  const text = rules?.forPrompt(request, [], prompt) ?? '';
  return text === '' ? prompt : `${text}\n\n${prompt}`;
}

/** A tool result with the rules for the files its call touched, or unchanged when none are new. */
export function resultWithScopedRules(
  rules: ScopedRulesRun,
  call: AgentToolCall,
  result: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
  const text = rules.forToolCall(call);
  return text === '' ? result : { ...result, [SCOPED_RULES_RESULT_FIELD]: text };
}

/** Wraps a toolkit so a file read or edited for the first time brings its rules along. */
export function withScopedRules(
  toolkit: AgentToolkit,
  rules: ScopedRulesRun | undefined,
): AgentToolkit {
  if (rules === undefined) return toolkit;
  return {
    ...toolkit,
    execute: async (call, signal) => {
      const result = await toolkit.execute(call, signal);
      return isRecord(result) ? resultWithScopedRules(rules, call, result) : result;
    },
  };
}
