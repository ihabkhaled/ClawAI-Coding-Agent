import { realpath } from 'node:fs/promises';
import path from 'node:path';

import * as vscode from 'vscode';

import { isSearchablePath } from '../core/searchable-path';
import { resolveCanonicalWorkspacePath } from '../core/workspace-file-containment';

/**
 * Where a found file really is: '' when no link is involved, its path from the
 * folder when a link stays inside, and nothing when it leaves or cannot be read.
 */
async function linkTarget(file: string, root: string): Promise<string | undefined> {
  try {
    const real = await realpath(file);
    if (real === file) return '';
    const inside = path.relative(await resolveCanonicalWorkspacePath(root), real);
    const outside =
      inside === '..' || inside.startsWith(`..${path.sep}`) || path.isAbsolute(inside);
    return outside ? undefined : inside.replaceAll(path.sep, '/');
  } catch (error: unknown) {
    // A name with nothing behind it holds nothing to leak.
    return (error as { code?: string }).code === 'ENOENT' ? '' : undefined;
  }
}

/** Drops what a link, a shipped secret list or a written rule keeps out of an answer. */
export async function searchableFiles(
  files: readonly vscode.Uri[],
  root: vscode.Uri,
  guard: { exclusionOf(path: string): unknown },
  hiddenPaths?: () => Promise<(path: string) => boolean>,
): Promise<vscode.Uri[]> {
  const hidden = await hiddenPaths?.();
  // The private guard judges the link's target too, not only the name that was found.
  const allowed = (path: string): boolean =>
    isSearchablePath(path) && guard.exclusionOf(path) === undefined && hidden?.(path) !== true;
  const kept = await Promise.all(
    files.map(async (uri) => {
      if (!allowed(vscode.workspace.asRelativePath(uri, false))) return false;
      const target = await linkTarget(uri.fsPath, root.fsPath);
      return target === '' || (target !== undefined && allowed(target));
    }),
  );
  return files.filter((_, index) => kept[index] === true);
}
