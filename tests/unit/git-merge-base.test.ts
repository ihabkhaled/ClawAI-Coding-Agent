import { beforeEach, describe, expect, it, vi } from 'vitest';

const runCommandSpec = vi.hoisted(() => vi.fn());
vi.mock('../../src/infrastructure/bounded-command-runner', () => ({ runCommandSpec }));

const { gitMergeBase, isBranchName } = await import('../../src/infrastructure/git-merge-base');

const commit = 'a'.repeat(40);

describe('gitMergeBase', () => {
  beforeEach(() => {
    runCommandSpec.mockReset();
  });

  it('returns the commit the branch left its base at', async () => {
    runCommandSpec.mockResolvedValue({ exitCode: 0, stdout: `${commit}\n` });
    await expect(gitMergeBase('/repo', 'main')).resolves.toBe(commit);
    expect(runCommandSpec).toHaveBeenCalledOnce();
    expect(runCommandSpec.mock.calls[0]?.[0]).toMatchObject({
      executable: 'git',
      arguments: ['merge-base', 'main', 'HEAD'],
    });
  });

  it('tries the remote branch when there is no local one', async () => {
    runCommandSpec
      .mockResolvedValueOnce({ exitCode: 128, stdout: '' })
      .mockResolvedValueOnce({ exitCode: 0, stdout: commit });
    await expect(gitMergeBase('/repo', 'main')).resolves.toBe(commit);
    expect(runCommandSpec.mock.calls[1]?.[0]).toMatchObject({
      arguments: ['merge-base', 'origin/main', 'HEAD'],
    });
  });

  it('answers undefined when nothing is shared or the output is not a commit', async () => {
    runCommandSpec.mockResolvedValue({ exitCode: 0, stdout: 'not a commit' });
    await expect(gitMergeBase('/repo', 'main')).resolves.toBeUndefined();
  });

  it.each(['--output=x', 'a..b', 'a b', '', 'main:file', '@{u}'])(
    'never hands %j to Git',
    async (name) => {
      expect(isBranchName(name)).toBe(false);
      await expect(gitMergeBase('/repo', name)).resolves.toBeUndefined();
      expect(runCommandSpec).not.toHaveBeenCalled();
    },
  );

  it('accepts ordinary branch names', () => {
    expect(isBranchName('release/1.2')).toBe(true);
  });
});
