import { lstat, readdir, readFile, realpath, unlink } from 'node:fs/promises';
import path from 'node:path';

import { WORKTREE_MAX_ENTRIES } from '../core/worktree-setup.constants';

/** The most a `.git` pointer file can sensibly hold. */
const POINTER_MAX_BYTES = 8_192;
const POINTER_PREFIX = 'gitdir:';

export interface WorktreeTree {
  /** The administrative folder git keeps for this worktree. */
  readonly admin: string;
  /** Every symbolic link and junction, relative, with `/` separators. */
  readonly links: readonly string[];
  /** Whether another repository (a clone or a submodule) sits inside. */
  readonly nestedRepository: boolean;
}

/** Same place on disk, for two absolute paths; Windows compares without regard to case. */
export function samePath(left: string, right: string): boolean {
  return path.relative(left, right) === '';
}

export async function pathExists(target: string): Promise<boolean> {
  try {
    await lstat(target);
    return true;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return false;
    throw error;
  }
}

/**
 * The administrative folder of a linked worktree, or a refusal.
 *
 * A main checkout and a submodule are refused, and so is a folder whose `.git`
 * file points at a worktree that does not point back: nothing here may ever
 * clean a folder that is not a worktree of its own.
 */
async function linkedWorktreeAdmin(root: string): Promise<string> {
  if (!(await lstat(root)).isDirectory()) throw new Error('The worktree is not a folder');
  const pointer = path.join(root, '.git');
  const stat = await lstat(pointer);
  if (!stat.isFile() || stat.size > POINTER_MAX_BYTES) throw new Error('Not a linked worktree');
  const text = await readFile(pointer, 'utf8');
  if (!text.startsWith(POINTER_PREFIX)) throw new Error('Not a linked worktree');
  const admin = path.resolve(root, text.slice(POINTER_PREFIX.length).trim());
  if (path.basename(path.dirname(admin)) !== 'worktrees') throw new Error('Not a linked worktree');
  const back = (await readFile(path.join(admin, 'gitdir'), 'utf8')).trim();
  if (!samePath(await realpath(path.resolve(admin, back)), await realpath(pointer)))
    throw new Error('Not a linked worktree');
  return admin;
}

/**
 * Lists the links below a worktree without ever entering one.
 *
 * Node reports a junction as a link. A mounted volume is not reported as one,
 * so each folder must also resolve to its own place and be on the same device;
 * a folder that does not is refused rather than entered.
 */
export async function scanWorktree(root: string): Promise<WorktreeTree> {
  const admin = await linkedWorktreeAdmin(root);
  const realRoot = await realpath(root);
  const { dev } = await lstat(root);
  const links: string[] = [];
  const pending = [''];
  let nestedRepository = false;
  let seen = 0;
  for (let folder = pending.pop(); folder !== undefined; folder = pending.pop()) {
    if (!samePath(await realpath(path.join(root, folder)), path.join(realRoot, folder)))
      throw new Error('A folder in the worktree leads outside it');
    for (const name of await readdir(path.join(root, folder))) {
      seen += 1;
      if (seen > WORKTREE_MAX_ENTRIES) throw new Error('The worktree has too many files to check');
      const relative = folder === '' ? name : `${folder}/${name}`;
      if (name === '.git' && folder !== '') nestedRepository = true;
      const stat = await lstat(path.join(root, relative));
      if (stat.isSymbolicLink()) links.push(relative);
      else if (stat.isDirectory()) {
        if (stat.dev !== dev) throw new Error('Another disk is mounted in the worktree');
        pending.push(relative);
      }
    }
  }
  return { admin, links, nestedRepository };
}

/**
 * Removes every link and junction below a worktree, and nothing they point to.
 *
 * Run before anything deletes the worktree recursively: git on Windows walks
 * through a junction and empties the real folder behind it, for example a
 * shared `node_modules`. Only `unlink` is used, which cannot remove a real
 * folder. Throws, with the worktree still there, when a link is left.
 */
export async function unlinkWorktreeLinks(root: string): Promise<readonly string[]> {
  if (!(await pathExists(root))) return [];
  const { admin, links } = await scanWorktree(root);
  if (await pathExists(path.join(admin, 'locked'))) throw new Error('The worktree is locked');
  const realRoot = await realpath(root);
  for (const link of links) {
    const target = path.join(root, link);
    const folder = path.dirname(link);
    if (!samePath(await realpath(path.dirname(target)), path.join(realRoot, folder)))
      throw new Error('A folder in the worktree leads outside it');
    if (!(await lstat(target)).isSymbolicLink())
      throw new Error('The worktree changed while its links were being removed');
    await unlink(target);
  }
  if (links.length > 0 && (await scanWorktree(root)).links.length > 0)
    throw new Error('A link in the worktree could not be removed');
  return links;
}
