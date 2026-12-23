import { readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';

import { isPathInside } from '../core/path-inside';
import { isSensitiveWorkspacePath } from '../core/workspace-path-policy';

/** Larger files make the editor slow, and nobody can follow them anyway. */
export const MAX_FOLLOWED_FILE_BYTES = 1_048_576;

/** Text, but opened as raw JSON it helps nobody. */
const SKIPPED_EXTENSIONS: ReadonlySet<string> = new Set(['.ipynb']);

/**
 * Whether the editor may open this file on its own.
 *
 * Decided on the real path, so a link inside the folder cannot lead outside it
 * or to a key file. Anything that cannot be checked is a no.
 */
export async function mayFollowFile(folder: string, file: string): Promise<boolean> {
  if (SKIPPED_EXTENSIONS.has(path.extname(file).toLowerCase())) return false;
  try {
    const [realFolder, realFile] = await Promise.all([realpath(folder), realpath(file)]);
    if (!isPathInside(realFolder, realFile)) return false;
    if (isSensitiveWorkspacePath(path.relative(realFolder, realFile))) return false;
    const details = await stat(realFile);
    if (!details.isFile() || details.size > MAX_FOLLOWED_FILE_BYTES) return false;
    // A zero byte is what marks a file as binary for the editor too.
    return !(await readFile(realFile)).includes(0);
  } catch {
    return false;
  }
}
