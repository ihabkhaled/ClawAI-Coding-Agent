import { constants } from 'node:fs';
import { lstat, mkdir, open, realpath, unlink } from 'node:fs/promises';
import path from 'node:path';

import { isCopyablePath, shallowFirst, splitNul } from '../core/worktree-setup';
import {
  WORKTREE_COPY_MAX_CONSIDERED,
  WORKTREE_INCLUDE_FILE,
  WORKTREE_INCLUDE_MAX_BYTES,
} from '../core/worktree-setup.constants';

import { worktreeGit } from './worktree-git';
import { pathExists, samePath } from './worktree-links';

import type {
  CopyCandidate,
  CopyReport,
  IncludeScan,
  LeftOutFile,
  LeftOutReason,
} from '../core/worktree-setup.types';

/** A file that was not copied for a reason worth telling. */
class LeftOut extends Error {
  constructor(readonly reason: LeftOutReason) {
    super(reason);
  }
}

/** The paths git ignores in this checkout, by its own rules. */
async function ignoredIn(
  checkout: string,
  paths: readonly string[],
  signal: AbortSignal,
): Promise<ReadonlySet<string>> {
  if (paths.length === 0) return new Set();
  const output = await worktreeGit(checkout, ['check-ignore', '-z', '--stdin'], {
    signal,
    stdin: `${paths.join('\0')}\0`,
    // 1 means that none of them is ignored.
    accept: [0, 1],
  });
  return new Set(splitNul(output));
}

/**
 * The file as it is now, or nothing when it is a link, sits behind one, or is
 * not a plain file. Resolving the folder catches a link at any depth.
 */
async function plainFile(realRoot: string, relative: string): Promise<CopyCandidate | undefined> {
  try {
    const target = path.join(realRoot, relative);
    const folder = path.dirname(target);
    if (!samePath(await realpath(folder), folder)) return undefined;
    const stat = await lstat(target);
    return stat.isFile()
      ? { path: relative, size: stat.size, modifiedMs: stat.mtimeMs }
      : undefined;
  } catch {
    return undefined;
  }
}

async function usableIncludeFile(source: string, signal: AbortSignal): Promise<boolean> {
  const stat = await lstat(path.join(source, WORKTREE_INCLUDE_FILE));
  if (!stat.isFile() || stat.size > WORKTREE_INCLUDE_MAX_BYTES) return false;
  // Patterns are read from the top of the repository, so the folder has to be it.
  return (await worktreeGit(source, ['rev-parse', '--show-prefix'], { signal })).trim() === '';
}

/**
 * The files that the include file names and git ignores, in both checkouts.
 *
 * Git matches the patterns, so they mean exactly what they mean in a
 * `.gitignore`. A file the new checkout would not ignore is left out: it would
 * show up there as the agent's own change.
 */
export async function findIncludedFiles(
  source: string,
  worktree: string,
  signal: AbortSignal,
): Promise<IncludeScan> {
  if (!(await pathExists(path.join(source, WORKTREE_INCLUDE_FILE)))) return { kind: 'none' };
  if (!(await usableIncludeFile(source, signal))) return { kind: 'unusable' };
  const listed = splitNul(
    await worktreeGit(
      source,
      ['ls-files', '--others', '--ignored', `--exclude-from=${WORKTREE_INCLUDE_FILE}`, '-z'],
      { signal },
    ),
  );
  const matches = shallowFirst(listed.filter(isCopyablePath));
  const considered = matches.slice(0, WORKTREE_COPY_MAX_CONSIDERED);
  const leftOut: LeftOutFile[] = matches
    .slice(WORKTREE_COPY_MAX_CONSIDERED)
    .map((file) => ({ path: file, reason: 'too-many' }));
  const ignoredHere = await ignoredIn(source, considered, signal);
  const wanted = considered.filter((file) => ignoredHere.has(file));
  const ignoredThere = await ignoredIn(worktree, wanted, signal);
  const realSource = await realpath(source);
  const candidates: CopyCandidate[] = [];
  for (const file of wanted) {
    signal.throwIfAborted();
    const found = await plainFile(realSource, file);
    if (!ignoredThere.has(file)) leftOut.push({ path: file, reason: 'not-ignored' });
    else if (found === undefined) leftOut.push({ path: file, reason: 'link' });
    else candidates.push(found);
  }
  return { kind: 'found', candidates, leftOut };
}

/** Reads exactly the file that was approved, through one handle that never follows a link. */
async function readApproved(
  realSource: string,
  approved: CopyCandidate,
): Promise<{ readonly content: Buffer; readonly mode: number }> {
  const current = await plainFile(realSource, approved.path);
  if (current === undefined) throw new LeftOut('link');
  // Windows has no such flag; there the check just above is the guard.
  const noFollow = process.platform === 'win32' ? 0 : constants.O_NOFOLLOW;
  const handle = await open(path.join(realSource, approved.path), constants.O_RDONLY | noFollow);
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size !== approved.size || stat.mtimeMs !== approved.modifiedMs)
      throw new LeftOut('changed');
    return { content: await handle.readFile(), mode: (stat.mode & 0o777) | 0o600 };
  } finally {
    await handle.close();
  }
}

/** Makes the folders one by one, so a link the checkout brought along is never walked through. */
async function makeFolders(realWorktree: string, folder: string): Promise<void> {
  let current = realWorktree;
  for (const segment of folder === '.' ? [] : folder.split('/')) {
    current = path.join(current, segment);
    if (!(await pathExists(current))) await mkdir(current);
    if (!(await lstat(current)).isDirectory()) throw new LeftOut('link');
  }
  if (!samePath(await realpath(current), current)) throw new LeftOut('link');
}

async function copyOne(
  realSource: string,
  realWorktree: string,
  approved: CopyCandidate,
): Promise<void> {
  const { content, mode } = await readApproved(realSource, approved);
  await makeFolders(realWorktree, path.posix.dirname(approved.path));
  const target = path.join(realWorktree, approved.path);
  if (await pathExists(target)) throw new LeftOut('exists');
  // `wx` creates or fails: an existing file, or a link, is never written through.
  const handle = await open(target, 'wx', mode);
  try {
    await handle.writeFile(content);
    await handle.close();
  } catch (error) {
    await handle.close().catch(() => undefined);
    await unlink(target).catch(() => undefined);
    throw error;
  }
}

/** Copies the approved files. One that cannot be copied is reported and the others go on. */
export async function copyIncludedFiles(
  source: string,
  worktree: string,
  files: readonly CopyCandidate[],
  signal: AbortSignal,
): Promise<CopyReport> {
  const realSource = await realpath(source);
  const realWorktree = await realpath(worktree);
  const copied: string[] = [];
  const leftOut: LeftOutFile[] = [];
  for (const file of files) {
    signal.throwIfAborted();
    try {
      await copyOne(realSource, realWorktree, file);
      copied.push(file.path);
    } catch (error) {
      leftOut.push({ path: file.path, reason: error instanceof LeftOut ? error.reason : 'failed' });
    }
  }
  return { copied, leftOut };
}
