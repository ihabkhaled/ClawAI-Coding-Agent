import { mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  copyIncludedFiles,
  findIncludedFiles,
} from '../../src/infrastructure/worktree-file-copier';
import { pathExists } from '../../src/infrastructure/worktree-links';
import { runGit, worktreeRepository, writeAt } from '../helpers/worktree-repository';

import type { WorktreeRepository } from '../helpers/worktree-repository';

let setup: WorktreeRepository;
let worktree: string;
const { signal } = new AbortController();

beforeEach(async () => {
  setup = await worktreeRepository();
  worktree = await setup.addWorktree('one');
}, 30_000);
afterEach(async () => {
  await setup.dispose();
}, 30_000);

async function found() {
  const scan = await findIncludedFiles(setup.repository, worktree, signal);
  if (scan.kind !== 'found') throw new Error(`Expected a list, got ${scan.kind}`);
  return scan;
}

const include = (text: string) => writeAt(setup.repository, '.worktreeinclude', text);

describe('files for a new worktree', () => {
  it('does nothing without an include file', async () => {
    await expect(findIncludedFiles(setup.repository, worktree, signal)).resolves.toEqual({
      kind: 'none',
    });
  }, 30_000);

  it('takes only files that are both named and ignored, with gitignore syntax', async () => {
    await include('# comment\n*.local\n!skip.local\ncache/keep/\nnotes.txt\ncode.ts\n');
    await writeAt(setup.repository, 'app/settings.local', 'a');
    await writeAt(setup.repository, 'skip.local', 'b');
    await writeAt(setup.repository, 'cache/keep/data.bin', 'c');
    await writeAt(setup.repository, 'cache/other.bin', 'd');
    await writeAt(setup.repository, 'notes.txt', 'named, but not ignored');

    const { candidates } = await found();

    expect(candidates.map((file) => file.path)).toEqual([
      'app/settings.local',
      'cache/keep/data.bin',
    ]);
    const report = await copyIncludedFiles(setup.repository, worktree, candidates, signal);
    expect(report.leftOut).toEqual([]);
    expect(await readFile(path.join(worktree, 'cache/keep/data.bin'), 'utf8')).toBe('c');
    expect(await runGit(worktree, ['status', '--porcelain'])).toBe('');
  }, 30_000);

  it('leaves out a file the new worktree would not ignore', async () => {
    await writeAt(setup.repository, '.gitignore', '*.local\n*.fresh\n');
    await include('*.fresh\n');
    await writeAt(setup.repository, 'a.fresh', 'a');
    await expect(found()).resolves.toMatchObject({
      candidates: [],
      leftOut: [{ path: 'a.fresh', reason: 'not-ignored' }],
    });
  }, 30_000);

  it('never reads through a link out of the workspace', async () => {
    const outside = path.join(setup.base, 'outside');
    await writeAt(outside, 'private.local', 'private');
    await symlink(outside, path.join(setup.repository, 'cache'), 'junction');
    await include('cache\ncache/\n*.local\n');

    expect((await found()).candidates).toEqual([]);

    const forged = [{ path: 'cache/private.local', size: 7, modifiedMs: 0 }];
    await expect(copyIncludedFiles(setup.repository, worktree, forged, signal)).resolves.toEqual({
      copied: [],
      leftOut: [{ path: 'cache/private.local', reason: 'link' }],
    });
  }, 30_000);

  it('never writes through a link in the worktree', async () => {
    const outside = path.join(setup.base, 'outside');
    await mkdir(outside);
    await include('cache/\n');
    await writeAt(setup.repository, 'cache/data.txt', 'data');
    const { candidates } = await found();
    expect(candidates).toHaveLength(1);
    await symlink(outside, path.join(worktree, 'cache'), 'junction');

    const report = await copyIncludedFiles(setup.repository, worktree, candidates, signal);

    expect(report).toEqual({ copied: [], leftOut: [{ path: 'cache/data.txt', reason: 'link' }] });
    expect(await pathExists(path.join(outside, 'data.txt'))).toBe(false);
  }, 30_000);

  it('overwrites nothing and copies nothing that changed after it was shown', async () => {
    await include('*.local\n');
    await writeAt(setup.repository, 'a.local', 'mine');
    await writeAt(setup.repository, 'b.local', 'small');
    await writeAt(setup.repository, 'c.local', 'fine');
    const { candidates } = await found();
    await writeAt(worktree, 'a.local', 'already here');
    await writeAt(setup.repository, 'b.local', 'something else now');

    const report = await copyIncludedFiles(setup.repository, worktree, candidates, signal);

    expect(report).toEqual({
      copied: ['c.local'],
      leftOut: [
        { path: 'a.local', reason: 'exists' },
        { path: 'b.local', reason: 'changed' },
      ],
    });
    expect(await readFile(path.join(worktree, 'a.local'), 'utf8')).toBe('already here');
  }, 30_000);

  it('does not use an include file that is a folder, too large, or not at the top', async () => {
    const unusable = { kind: 'unusable' };
    const file = path.join(setup.repository, '.worktreeinclude');
    await mkdir(file);
    await expect(findIncludedFiles(setup.repository, worktree, signal)).resolves.toEqual(unusable);
    await rm(file, { recursive: true });
    await writeFile(file, '#'.repeat(64 * 1024 + 1));
    await expect(findIncludedFiles(setup.repository, worktree, signal)).resolves.toEqual(unusable);
    await writeAt(setup.repository, 'app/.worktreeinclude', '*.local\n');
    await expect(
      findIncludedFiles(path.join(setup.repository, 'app'), worktree, signal),
    ).resolves.toEqual(unusable);
  }, 30_000);
});
