import { mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { pathExists } from '../../src/infrastructure/worktree-links';
import { AgentWorktreeService } from '../../src/services/agent-worktree-service';
import { runGit, worktreeRepository, writeAt } from '../helpers/worktree-repository';

import type { WorktreeRepository } from '../helpers/worktree-repository';

let setup: WorktreeRepository;
let inUse: string[];
const onUnreadable = vi.fn();

beforeEach(async () => {
  setup = await worktreeRepository();
  inUse = [];
  onUnreadable.mockReset();
}, 30_000);
afterEach(async () => {
  await setup.dispose();
}, 30_000);

const service = () =>
  new AgentWorktreeService({
    folder: setup.repository,
    subAgentRoot: setup.storage,
    inUse: () => inUse,
    onUnreadable,
  });

async function blockerOf(worktree: string): Promise<string | undefined> {
  const entry = (await service().list()).find((listed) => listed.path === worktree);
  expect(entry).toBeDefined();
  return entry?.blocker;
}

/** Refused, and still complete on disk. */
async function expectKept(worktree: string, blocker: string): Promise<void> {
  expect(await blockerOf(worktree)).toBe(blocker);
  await expect(service().remove(worktree)).resolves.toEqual({ removed: false, blocker });
  expect(await pathExists(path.join(worktree, 'code.ts'))).toBe(true);
}

describe('the agent worktrees', () => {
  it('lists only worktrees in the two agent folders', async () => {
    const sub = await setup.addWorktree('sub');
    const session = await setup.addWorktree(
      'session',
      path.join(setup.repository, '.clawai', 'worktrees'),
    );
    const own = await setup.addWorktree('own', path.join(setup.base, 'mine'));
    const nested = await setup.addWorktree('nested', path.join(setup.storage, 'deeper'));

    const listed = (await service().list()).map((entry) => entry.path);
    expect([...listed].sort()).toEqual([session, sub].sort());
    for (const other of [own, nested, setup.repository]) {
      await expect(service().remove(other)).resolves.toMatchObject({ removed: false });
      expect(await pathExists(path.join(other, 'code.ts'))).toBe(true);
    }
  }, 60_000);

  it('removes a finished worktree with its ignored files and keeps the branch', async () => {
    const worktree = await setup.addWorktree('one');
    await writeAt(worktree, 'cache/output.txt', 'built\n');

    await expect(service().remove(worktree)).resolves.toEqual({ removed: true, unlinked: 0 });

    expect(await pathExists(worktree)).toBe(false);
    expect(await runGit(setup.repository, ['branch', '--list', 'clawai/one'])).toContain('one');
    expect(await runGit(setup.repository, ['worktree', 'list'])).not.toContain('clawai/one');
  }, 30_000);

  it('removes a worktree with a linked node_modules and leaves the real folder whole', async () => {
    const real = path.join(setup.repository, 'node_modules');
    await writeAt(real, 'package/index.js', 'keep me\n');
    const worktree = await setup.addWorktree('one');
    await symlink(real, path.join(worktree, 'node_modules'), 'junction');
    await mkdir(path.join(worktree, 'cache'));
    await symlink(real, path.join(worktree, 'cache/again'), 'junction');

    await expect(service().remove(worktree)).resolves.toEqual({ removed: true, unlinked: 2 });

    expect(await pathExists(worktree)).toBe(false);
    expect(await readFile(path.join(real, 'package/index.js'), 'utf8')).toBe('keep me\n');
  }, 30_000);

  it('does not mistake a link that git does not ignore for lost work', async () => {
    const outside = path.join(setup.base, 'outside');
    await writeAt(outside, 'data.txt', 'keep me\n');
    const worktree = await setup.addWorktree('one');
    await symlink(outside, path.join(worktree, 'shared'), 'junction');

    await expect(service().remove(worktree)).resolves.toEqual({ removed: true, unlinked: 1 });
    expect(await readFile(path.join(outside, 'data.txt'), 'utf8')).toBe('keep me\n');
  }, 30_000);

  it('keeps changed, staged and new files', async () => {
    const changed = await setup.addWorktree('changed');
    await writeFile(path.join(changed, 'code.ts'), 'two\n');
    await expectKept(changed, 'uncommitted');

    const staged = await setup.addWorktree('staged');
    await writeFile(path.join(staged, 'code.ts'), 'two\n');
    await runGit(staged, ['add', '.']);
    await expectKept(staged, 'uncommitted');

    const added = await setup.addWorktree('added');
    await writeFile(path.join(added, 'new.ts'), 'new\n');
    // A repository setting must not be able to hide it.
    await runGit(setup.repository, ['config', 'status.showUntrackedFiles', 'no']);
    await expectKept(added, 'uncommitted');
  }, 60_000);

  it('keeps commits that are nowhere else, and lets go once they are', async () => {
    const worktree = await setup.addWorktree('one');
    await writeFile(path.join(worktree, 'code.ts'), 'two\n');
    await runGit(worktree, ['commit', '-am', 'work']);
    await expectKept(worktree, 'unpushed');

    await runGit(setup.repository, ['merge', '--ff-only', 'clawai/one']);
    expect(await blockerOf(worktree)).toBeUndefined();
  }, 60_000);

  it('keeps a commit made on a detached head', async () => {
    const worktree = await setup.addWorktree('one');
    await runGit(worktree, ['checkout', '--detach']);
    await writeFile(path.join(worktree, 'code.ts'), 'two\n');
    await runGit(worktree, ['commit', '-am', 'work']);
    await expectKept(worktree, 'unpushed');
  }, 30_000);

  it('keeps one in use, a locked one and one with a repository inside', async () => {
    const used = await setup.addWorktree('used');
    inUse = [used];
    await expectKept(used, 'in-use');

    const locked = await setup.addWorktree('locked');
    await runGit(setup.repository, ['worktree', 'lock', locked]);
    await expectKept(locked, 'locked');

    const nested = await setup.addWorktree('nested');
    await mkdir(path.join(nested, 'cache/clone'), { recursive: true });
    await runGit(path.join(nested, 'cache/clone'), ['init']);
    await expectKept(nested, 'nested-repository');
  }, 60_000);

  it('keeps a worktree whose .git file was pointed at another one', async () => {
    const worktree = await setup.addWorktree('one');
    const other = await setup.addWorktree('two');
    await writeFile(path.join(worktree, 'code.ts'), 'unsaved work\n');
    // Git hides a .git file on Windows, and a hidden file cannot be overwritten: replace it.
    await rm(path.join(worktree, '.git'));
    await writeFile(path.join(worktree, '.git'), await readFile(path.join(other, '.git'), 'utf8'));
    await expectKept(worktree, 'unreadable');
    expect(onUnreadable).toHaveBeenCalled();
  }, 30_000);
});
