import { lstat, mkdir, readFile, rename, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { scanWorktree, unlinkWorktreeLinks } from '../../src/infrastructure/worktree-links';
import { runGit, worktreeRepository, writeAt } from '../helpers/worktree-repository';

import type { WorktreeRepository } from '../helpers/worktree-repository';

let setup: WorktreeRepository;

beforeEach(async () => {
  setup = await worktreeRepository();
}, 30_000);
afterEach(async () => {
  await setup.dispose();
}, 30_000);

/** A folder outside every worktree whose content must survive everything below. */
async function preciousFolder(): Promise<string> {
  const folder = path.join(setup.base, 'precious');
  await writeAt(folder, 'package/index.js', 'keep me\n');
  await writeAt(folder, 'top.txt', 'keep me\n');
  return folder;
}

async function expectUntouched(folder: string): Promise<void> {
  expect(await readFile(path.join(folder, 'package/index.js'), 'utf8')).toBe('keep me\n');
  expect(await readFile(path.join(folder, 'top.txt'), 'utf8')).toBe('keep me\n');
}

describe('links inside a worktree', () => {
  it('unlinks junctions at any depth and leaves what they point to', async () => {
    const precious = await preciousFolder();
    const worktree = await setup.addWorktree('one');
    await mkdir(path.join(worktree, 'cache/deep'), { recursive: true });
    // 'junction' is what `mklink /J` makes on Windows; elsewhere it is a plain link.
    await symlink(precious, path.join(worktree, 'node_modules'), 'junction');
    await symlink(precious, path.join(worktree, 'cache/deep/again'), 'junction');

    const links = await unlinkWorktreeLinks(worktree);

    expect([...links].sort()).toEqual(['cache/deep/again', 'node_modules']);
    await expect(lstat(path.join(worktree, 'node_modules'))).rejects.toThrow();
    expect(await readFile(path.join(worktree, 'code.ts'), 'utf8')).toBe('one\n');
    await expectUntouched(precious);
  }, 30_000);

  it('unlinks a link that points back into the worktree or to nothing', async () => {
    const worktree = await setup.addWorktree('one');
    const gone = path.join(setup.base, 'gone');
    await mkdir(gone);
    await symlink(worktree, path.join(worktree, 'loop'), 'junction');
    await symlink(gone, path.join(worktree, 'dangling'), 'junction');
    await rename(gone, path.join(setup.base, 'moved'));

    expect([...(await unlinkWorktreeLinks(worktree))].sort()).toEqual(['dangling', 'loop']);
    expect(await readFile(path.join(worktree, 'code.ts'), 'utf8')).toBe('one\n');
  }, 30_000);

  it('never touches the main checkout, a plain folder or a link to a worktree', async () => {
    const precious = await preciousFolder();
    await symlink(precious, path.join(setup.repository, 'node_modules'), 'junction');
    await expect(unlinkWorktreeLinks(setup.repository)).rejects.toThrow('Not a linked worktree');
    expect((await lstat(path.join(setup.repository, 'node_modules'))).isSymbolicLink()).toBe(true);
    await expect(unlinkWorktreeLinks(precious)).rejects.toThrow();

    const worktree = await setup.addWorktree('one');
    await symlink(worktree, path.join(setup.base, 'alias'), 'junction');
    await expect(unlinkWorktreeLinks(path.join(setup.base, 'alias'))).rejects.toThrow();
    await expectUntouched(precious);
  }, 30_000);

  it('refuses a folder whose .git file claims another worktree', async () => {
    const precious = await preciousFolder();
    const worktree = await setup.addWorktree('one');
    const pointer = await readFile(path.join(worktree, '.git'), 'utf8');
    await writeFile(path.join(precious, '.git'), pointer);
    await symlink(worktree, path.join(precious, 'linked'), 'junction');

    await expect(unlinkWorktreeLinks(precious)).rejects.toThrow('Not a linked worktree');
    expect((await lstat(path.join(precious, 'linked'))).isSymbolicLink()).toBe(true);
  }, 30_000);

  it('leaves the links of a locked worktree and does nothing for a missing one', async () => {
    const precious = await preciousFolder();
    const worktree = await setup.addWorktree('one');
    await symlink(precious, path.join(worktree, 'node_modules'), 'junction');
    await runGit(setup.repository, ['worktree', 'lock', worktree]);

    await expect(unlinkWorktreeLinks(worktree)).rejects.toThrow('locked');
    expect((await lstat(path.join(worktree, 'node_modules'))).isSymbolicLink()).toBe(true);
    await expect(unlinkWorktreeLinks(path.join(setup.base, 'nowhere'))).resolves.toEqual([]);
  }, 30_000);

  it('reports another repository inside', async () => {
    const worktree = await setup.addWorktree('one');
    expect((await scanWorktree(worktree)).nestedRepository).toBe(false);
    await mkdir(path.join(worktree, 'cache/clone'), { recursive: true });
    await runGit(path.join(worktree, 'cache/clone'), ['init']);
    expect((await scanWorktree(worktree)).nestedRepository).toBe(true);
  }, 30_000);
});
