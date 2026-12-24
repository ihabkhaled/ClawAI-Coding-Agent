import { folderPrivateGuard } from './private-files-workspace';
import { withoutPrivateGitPatches } from './private-git-output';

import type { PrivateFileGuard } from '../core/private-files.types';
import type { ToolLimits } from '../headless/headless-main.types';
import type { AgentToolCall } from './agent-sdk.types';

/** Tools that run something instead of naming a file; a terminal cannot be covered, and the docs say so. */
const TOOLS_WITHOUT_FILES: ReadonlySet<string> = new Set([
  'workspace.command',
  'workspace.shell',
  'workspace.notes',
  'task.plan',
  'code.gates',
  'http.request',
]);

/** Arguments that name one file or folder. */
const PATH_KEYS: readonly string[] = [
  'path',
  'to',
  'from',
  'source',
  'destination',
  'target',
  'file',
  'sourcePath',
];
/** Arguments that name several. */
const PATH_LIST_KEYS: readonly string[] = ['paths', 'files'];

function namedPaths(args: Readonly<Record<string, unknown>>): string[] {
  const named: string[] = [];
  for (const key of PATH_KEYS) {
    const value = args[key];
    if (typeof value === 'string') named.push(value);
  }
  for (const key of PATH_LIST_KEYS) {
    const value = args[key];
    if (Array.isArray(value))
      named.push(...value.filter((item): item is string => typeof item === 'string'));
  }
  return named;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function pathOf(entry: unknown): string | undefined {
  if (typeof entry === 'string') return entry;
  return isRecord(entry) && typeof entry.path === 'string' ? entry.path : undefined;
}

function isFolder(entry: unknown): boolean {
  return isRecord(entry) && entry.type === 'dir';
}

/** The entries of one result list that the lists allow. */
function allowed(entries: readonly unknown[], guard: PrivateFileGuard): unknown[] {
  return entries.filter((entry) => {
    const path = pathOf(entry);
    return path === undefined || guard.exclusionOf(path, isFolder(entry)) === undefined;
  });
}

/** A list, search or glob answer without the names and lines of private files. */
export function withoutPrivateEntries(value: unknown, guard: PrivateFileGuard): unknown {
  if (!isRecord(value)) return value;
  const result: Record<string, unknown> = { ...value };
  let hidden = 0;
  for (const key of ['entries', 'paths', 'matches']) {
    const entries = result[key];
    if (!Array.isArray(entries)) continue;
    const kept = allowed(entries, guard);
    hidden += entries.length - kept.length;
    result[key] = kept;
  }
  if (hidden > 0) {
    result.privateNote = 'Some results were left out because the user keeps those files private.';
  }
  return result;
}

/**
 * The one place the SDK's tools ask whether a file is private. Throws before
 * the call runs when it names a private file; the returned function removes
 * private files from what a list, search or glob found.
 */
export function guardPrivateCall(
  call: AgentToolCall,
  limits: ToolLimits,
): (value: unknown) => unknown {
  if (TOOLS_WITHOUT_FILES.has(call.toolName)) return (value) => value;
  const guard = folderPrivateGuard(
    limits.workspace,
    limits.privateExclude ?? [],
    limits.privateAbove,
  );
  for (const named of namedPaths(call.arguments)) guard.assertAllowed(named);
  const filter = (value: unknown): unknown =>
    withoutPrivateGitPatches(
      call.toolName === 'workspace.git' ? call.operation : '',
      withoutPrivateEntries(value, guard),
      guard,
    );
  return (value) => (value instanceof Promise ? value.then(filter) : filter(value));
}
