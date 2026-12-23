import {
  AUTO_REVIEW_HUMAN_FILE_PATTERN,
  AUTO_REVIEW_HUMAN_FILES,
  AUTO_REVIEW_HUMAN_FOLDERS,
} from './auto-review.constants';
import { isProtectedPath } from './protected-paths';
import { trimTrailing } from './trim-characters';
import {
  isSafeRelativeWorkspacePath,
  isSafeWorkspaceDirectoryPath,
  isSensitiveWorkspacePath,
  normalizeWorkspacePath,
} from './workspace-path-policy';

/** Windows ignores letter case and trailing dots, so `.VSCODE.` is `.vscode`. */
function segmentsOf(path: string): string[] {
  return normalizeWorkspacePath(path)
    .split('/')
    .map((segment) => trimTrailing(segment, '. ').toLowerCase());
}

/**
 * True when only the person may decide about this path: it may hold a secret,
 * run later as code, or change what the agent is allowed to do.
 */
export function isHumanOnlyPath(path: string): boolean {
  // 'likely': `HEAD~1` in a command is a git revision, not a Windows short name.
  if (isSensitiveWorkspacePath(path) || isProtectedPath(path, [], 'likely')) return true;
  const segments = segmentsOf(path);
  if (segments.some((segment) => AUTO_REVIEW_HUMAN_FOLDERS.has(segment))) return true;
  const name = segments.at(-1) ?? '';
  return AUTO_REVIEW_HUMAN_FILES.has(name) || AUTO_REVIEW_HUMAN_FILE_PATTERN.test(name);
}

/** A file the reviewer may be asked about: in the workspace, and not the person's own to decide. */
export function isReviewableWritePath(path: string): boolean {
  return isSafeRelativeWorkspacePath(path) && !isHumanOnlyPath(path);
}

/** Reading a build file is ordinary; reading a secret or leaving the workspace is not. */
export function isReviewableReadPath(path: string): boolean {
  return isSafeWorkspaceDirectoryPath(path) && !isSensitiveWorkspacePath(path);
}
