import { documentFormatOf, transcribableMediaKind } from './document-read-format';
import { privateList } from './private-files';
import { createPrivateGuard } from './private-files-guard';
import { SHIPPED_SECRET_STORE_RULES } from './private-files.constants';
import { isSafeToolDirectoryPath } from './workspace-path-policy';

import type { PolicyRequest } from './policy-v2';

/** The tools whose reads stay inside the workspace folder; anything else is still asked about. */
const PLAIN_READ_TOOLS: ReadonlySet<string> = new Set(['workspace.files']);

/** Named files and folders only. A search or glob picks its own files, so it still asks. */
const PLAIN_READ_OPERATIONS: ReadonlySet<string> = new Set([
  'binary-metadata',
  'list',
  'read',
  'stat',
]);

const secretStores = createPrivateGuard(
  { listsIn: () => [] },
  privateList('secret stores', '', SHIPPED_SECRET_STORE_RULES, 'ignore-file'),
);

/**
 * A local, harmless read of ordinary workspace files. Ask mode does not stop for
 * it: a card for every file opened is approved without being read, which makes
 * the cards that matter easier to wave through too.
 */
export function isPlainWorkspaceRead({
  effect,
  risk,
  subject,
}: Pick<PolicyRequest, 'effect' | 'risk' | 'subject'>): boolean {
  if (effect !== 'read' || risk !== 'R0' || subject === undefined) return false;
  if (!PLAIN_READ_TOOLS.has(subject.tool) || subject.otherRoot === true) return false;
  if (!PLAIN_READ_OPERATIONS.has(subject.operation)) return false;
  // A call that names no path picks its files some other way, which nothing here has looked at.
  if (subject.paths.length === 0) return false;
  if (subject.operation === 'read' && subject.paths.some(isSentOutToBeRead)) return false;
  return ordinaryPaths(subject.paths);
}

/** A document or recording is extracted by the backend: it leaves the machine and is billed. */
function isSentOutToBeRead(path: string): boolean {
  return documentFormatOf(path) !== undefined || transcribableMediaKind(path) !== undefined;
}

function ordinaryPaths(paths: readonly string[]): boolean {
  return paths.every(
    (path) => isSafeToolDirectoryPath(path) && secretStores.exclusionOf(path) === undefined,
  );
}

/**
 * Whether one "yes" may cover later calls of the same kind in this run. Only an
 * ordinary file write that Ask mode stopped for on its own: never a command, a
 * delete, a secret or protected file, web text, or a written rule, and never Strict.
 */
export function mayRepeat(
  { mode, effect, risk, subject }: PolicyRequest,
  code: string,
  personRequired: boolean,
): boolean {
  if (mode !== 'ASK' || code !== 'EXPLICIT_APPROVAL_REQUIRED' || personRequired) return false;
  if (effect !== 'workspace-write' || risk !== 'R1' || subject === undefined) return false;
  if (subject.tool !== 'workspace.files' || subject.protectedPaths !== undefined) return false;
  if (subject.otherRoot === true) return false;
  return subject.paths.length > 0 && ordinaryPaths(subject.paths);
}
