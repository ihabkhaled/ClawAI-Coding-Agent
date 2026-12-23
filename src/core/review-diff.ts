import { UNTRACKED_FILE_NOTE } from './review-diff.constants';
import { isSafeRelativeWorkspacePath } from './workspace-path-policy';

import type { ReviewableDiff } from './review-diff.types';

const FILE_SECTION = /^(?=diff --git )/mu;
const FILE_HEADER = /^diff --git a\/(.+?) b\/(.+)$/mu;
/** Porcelain v2 names an untracked file on a line of its own, `? path`. */
const UNTRACKED_PREFIX = '? ';

function isReviewableSection(section: string): boolean {
  const header = FILE_HEADER.exec(section);
  // Both names, so renaming a credential file does not let its content through.
  return [header?.[1], header?.[2]].every(
    (path) => path !== undefined && isSafeRelativeWorkspacePath(path.trim()),
  );
}

/** The untracked files of `git status --porcelain=v2`, as Git printed them. */
function untrackedPaths(status: string): string[] {
  return status
    .split(/\r?\n/u)
    .filter((line) => line.startsWith(UNTRACKED_PREFIX))
    .map((line) => line.slice(UNTRACKED_PREFIX.length));
}

/**
 * Turns Git's own output into the change a reviewer may see.
 *
 * `git diff` leaves out a file nobody has added yet, which is often the whole
 * of the new work, so each one is named with a header of its own. A file whose
 * name looks like a credential is dropped with its content, because the diff is
 * pasted into a model's prompt. A name Git had to quote cannot be matched to a
 * finding, so it is counted as left out instead of being silently ignored.
 */
export function reviewableDiff(diff: string, status: string): ReviewableDiff {
  const sections = diff.split(FILE_SECTION).filter((section) => section.trim().length > 0);
  const untracked = untrackedPaths(status);
  const kept = sections.filter(isReviewableSection);
  const added = untracked.filter(
    (path) => !path.startsWith('"') && isSafeRelativeWorkspacePath(path),
  );
  const headers = added.map((path) => `diff --git a/${path} b/${path}\n${UNTRACKED_FILE_NOTE}\n`);
  return {
    diff: [
      ...kept.map((section) => (section.endsWith('\n') ? section : `${section}\n`)),
      ...headers,
    ].join(''),
    withheldFiles: sections.length + untracked.length - kept.length - added.length,
  };
}
