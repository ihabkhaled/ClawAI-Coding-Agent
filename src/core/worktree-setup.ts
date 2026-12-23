import { trimTrailing } from './trim-characters';
import { isSensitiveWorkspacePath } from './workspace-path-policy';
import {
  WORKTREE_COPY_MAX_FILE_BYTES,
  WORKTREE_COPY_MAX_FILES,
  WORKTREE_COPY_MAX_PATH_CHARACTERS,
  WORKTREE_COPY_MAX_TOTAL_BYTES,
  WORKTREE_NEVER_COPIED,
  WORKTREE_SECRET_ENDINGS,
  WORKTREE_SECRET_FOLDERS,
  WORKTREE_SECRET_NAME,
  WORKTREE_SECRET_NAMES,
} from './worktree-setup.constants';

import type { CopyCandidate, CopyPlan, LeftOutFile, ListedWorktree } from './worktree-setup.types';

/** Characters that could end a path early, name a stream, or hide what is really listed. */
const UNSAFE_CHARACTERS = /[\p{Cc}\p{Cf}"\\:]/u;
/** `1 .D <sub> <mH> <mI> <mW> <hH> <hI> <path>`: a tracked file missing from the work tree. */
const MISSING_TRACKED = /^1 \.D(?: \S+){6} (.+)$/su;

/** The entries of a NUL-separated git listing. */
export function splitNul(output: string): string[] {
  return output.split('\0').filter((entry) => entry.length > 0);
}

function foldedSegments(path: string): string[] {
  return path
    .split('/')
    .map((segment) => trimTrailing(segment.normalize('NFKC'), '. ').toLowerCase());
}

/** Whether a listed path is a plain relative file path that may be copied at all. */
export function isCopyablePath(path: string): boolean {
  if (path.length > WORKTREE_COPY_MAX_PATH_CHARACTERS || UNSAFE_CHARACTERS.test(path)) return false;
  return (
    path.split('/').every((segment) => segment !== '' && !/[. ]$/u.test(segment)) &&
    foldedSegments(path).every((segment) => !WORKTREE_NEVER_COPIED.has(segment))
  );
}

/** Whether a file, by its name or its folder, is one that usually holds a secret. */
export function looksSecret(path: string): boolean {
  if (isSensitiveWorkspacePath(path)) return true;
  const segments = foldedSegments(path);
  const name = segments.at(-1) ?? '';
  return (
    segments.some((segment) => WORKTREE_SECRET_FOLDERS.has(segment)) ||
    WORKTREE_SECRET_NAMES.has(name) ||
    WORKTREE_SECRET_NAME.test(name) ||
    WORKTREE_SECRET_ENDINGS.some((ending) => name.endsWith(ending))
  );
}

/** Files near the top first, so a broad pattern cannot crowd out a root file. */
export function shallowFirst(paths: readonly string[]): string[] {
  const depth = (path: string): number => path.split('/').length;
  return [...paths].sort(
    (left, right) => depth(left) - depth(right) || (left < right ? -1 : Number(left > right)),
  );
}

/** What may be offered for copying, inside the bounds; everything else is named with its reason. */
export function planCopies(candidates: readonly CopyCandidate[], allowSecrets: boolean): CopyPlan {
  const files: CopyCandidate[] = [];
  const leftOut: LeftOutFile[] = [];
  let total = 0;
  for (const candidate of candidates) {
    const { path, size } = candidate;
    if (!allowSecrets && looksSecret(path)) leftOut.push({ path, reason: 'secret' });
    else if (size > WORKTREE_COPY_MAX_FILE_BYTES) leftOut.push({ path, reason: 'too-large' });
    else if (
      files.length >= WORKTREE_COPY_MAX_FILES ||
      total + size > WORKTREE_COPY_MAX_TOTAL_BYTES
    )
      leftOut.push({ path, reason: 'too-many' });
    else {
      total += size;
      files.push(candidate);
    }
  }
  return { files, leftOut };
}

/** Reads `git worktree list --porcelain`. The first entry is the main checkout. */
export function parseWorktreeList(output: string): ListedWorktree[] {
  return output
    .split(/\r?\n\r?\n/u)
    .map((block) => block.split(/\r?\n/u).filter((line) => line !== ''))
    .flatMap((lines) => {
      const path = lines.find((line) => line.startsWith('worktree '))?.slice('worktree '.length);
      if (path === undefined) return [];
      const branch = lines
        .find((line) => line.startsWith('branch refs/heads/'))
        ?.slice('branch refs/heads/'.length);
      return [
        {
          path,
          ...(branch === undefined ? {} : { branch }),
          locked: lines.some((line) => line === 'locked' || line.startsWith('locked ')),
        },
      ];
    });
}

/** Whether a path is one of the links, or is only reached through one. */
function reachedThroughLink(path: string, links: ReadonlySet<string>): boolean {
  let current = trimTrailing(path, '/');
  while (current !== '') {
    if (links.has(current)) return true;
    current = current.slice(0, Math.max(0, current.lastIndexOf('/')));
  }
  return false;
}

/**
 * Whether `git status --porcelain=v2 -z` shows work that removal would lose.
 *
 * An untracked link, or a file seen through one, is not work: only the link
 * goes, and what it points to stays. A tracked link this clean-up itself
 * unlinked is not work either. Anything not understood counts as work.
 */
export function hasOwnChanges(status: string, links: readonly string[]): boolean {
  const known = new Set(links);
  return splitNul(status).some((entry) => {
    if (entry.startsWith('# ')) return false;
    if (entry.startsWith('? ')) return !reachedThroughLink(entry.slice(2), known);
    const missing = MISSING_TRACKED.exec(entry)?.[1];
    return missing === undefined || !known.has(missing);
  });
}
