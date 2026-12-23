import { access, readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';

import { excludeGlob } from '../core/exclude-glob';
import { isPathInside } from '../core/path-inside';
import { isSensitiveWorkspacePath } from '../core/workspace-path-policy';
import { createIgnoreStack } from '../sdk/knowledge-ignore';
import { workspacePrivateGuard } from '../sdk/private-files-workspace';

/** Past these sizes a rule could be cut short and match less, so the file is refused instead. */
const GITIGNORE_BYTES = 262_144;
const EXCLUDE_CHARACTERS = 200;
const PATH_CHARACTERS = 1_024;
const REPOSITORY_LEVELS = 20;

function isMissing(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}

function relativeTo(root: string, file: string): string {
  return path.relative(root, file).replaceAll('\\', '/');
}

async function gitignoreText(directory: string): Promise<string> {
  const file = path.join(directory, '.gitignore');
  try {
    if ((await stat(file)).size > GITIGNORE_BYTES) throw new Error('The .gitignore is too large.');
    return await readFile(file, 'utf8');
  } catch (error: unknown) {
    if (isMissing(error)) return '';
    throw error;
  }
}

/** The repository the folder belongs to, whose rules also cover an opened subfolder. */
async function repositoryRoot(folder: string): Promise<string> {
  let current = folder;
  for (let level = 0; level < REPOSITORY_LEVELS; level += 1) {
    try {
      await access(path.join(current, '.git'));
      return current;
    } catch {
      const parent = path.dirname(current);
      if (parent === current) return folder;
      current = parent;
    }
  }
  return folder;
}

/** Git stops at an ignored folder, so every folder on the way down is tested too. */
async function isGitIgnored(folder: string, file: string): Promise<boolean> {
  const root = await repositoryRoot(folder);
  const stack = createIgnoreStack();
  stack.add('', await gitignoreText(root));
  const segments = relativeTo(root, file).split('/');
  for (let index = 1; index <= segments.length; index += 1) {
    const relative = segments.slice(0, index).join('/');
    const isDirectory = index < segments.length;
    if (stack.ignored(relative, isDirectory)) return true;
    if (isDirectory) stack.add(relative, await gitignoreText(path.join(root, relative)));
  }
  return false;
}

function isExcluded(relative: string, excludes: readonly string[]): boolean {
  return excludes.some(
    (pattern) => pattern.length > EXCLUDE_CHARACTERS || excludeGlob(pattern).test(relative),
  );
}

/**
 * Whether any part of this file may be sent for inline completion.
 *
 * Decided on the real path as well as the opened one, so a link with a harmless
 * name cannot stand in for a key file. Anything that cannot be checked is a no.
 */
export async function mayCompleteFile(
  folder: string,
  file: string,
  excludes: readonly string[],
): Promise<boolean> {
  try {
    const [realFolder, realFile] = await Promise.all([realpath(folder), realpath(file)]);
    if (!isPathInside(realFolder, realFile)) return false;
    const names = [relativeTo(folder, file), relativeTo(realFolder, realFile)];
    const barred = names.some(
      (name) =>
        name.length > PATH_CHARACTERS ||
        isSensitiveWorkspacePath(name) ||
        isExcluded(name, excludes),
    );
    // The user's own lists (.clawai/ignore, .cursorignore and the others) are read here too.
    const guard = workspacePrivateGuard(realFolder);
    const listed = names.some((name) => guard.exclusionOf(name) !== undefined);
    return !barred && !listed && !(await isGitIgnored(realFolder, realFile));
  } catch {
    return false;
  }
}
