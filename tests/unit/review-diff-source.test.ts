import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...values: unknown[]) =>
      message.replace(/\{(\d+)\}/gu, (_match, index: string) => String(values[Number(index)])),
  },
}));

const { ReviewDiffSource } = await import('../../src/services/review-diff-source');

const change = 'diff --git a/src/a.ts b/src/a.ts\n+x\n';

function setup(diff: string, commit: string | undefined = 'b'.repeat(40)) {
  const top = vi.fn(() => Promise.resolve(true));
  const execute = vi.fn((candidate: unknown) => {
    const { operation } = candidate as { readonly operation: 'diff' | 'status' };
    return Promise.resolve({
      operation,
      beforeHead: null,
      afterHead: null,
      beforeWorkingTreeHash: 'h',
      afterWorkingTreeHash: 'h',
      output: operation === 'diff' ? diff : '? src/new.ts\n',
    });
  });
  const mergeBase = vi.fn(() => Promise.resolve(commit));
  return {
    execute,
    mergeBase,
    source: new ReviewDiffSource({ git: { execute }, mergeBase, isRepositoryTop: top }),
    top,
  };
}

describe('ReviewDiffSource', () => {
  it('reads uncommitted work against HEAD, new files included', async () => {
    const { execute, mergeBase, source } = setup(change);
    const result = await source.getDiff({ rootKey: 'workspace-1', source: 'uncommitted' });
    expect(execute.mock.calls.map(([call]) => call)).toEqual([
      { rootKey: 'workspace-1', operation: 'diff', ref: 'HEAD' },
      { rootKey: 'workspace-1', operation: 'status' },
    ]);
    expect(mergeBase).not.toHaveBeenCalled();
    expect(result).toMatchObject({ baseRef: 'HEAD', withheldFiles: 0, truncated: false });
    expect(result.diff).toContain('src/new.ts');
  });

  it('reads a branch from the commit it left its base at', async () => {
    const { execute, source } = setup(change);
    const result = await source.getDiff({
      rootKey: 'workspace-1',
      source: 'branch',
      baseBranch: 'main',
    });
    expect(result.baseRef).toBe('b'.repeat(40));
    expect(execute.mock.calls[0]?.[0]).toMatchObject({ ref: 'b'.repeat(40) });
  });

  it('refuses a base it shares no commit with, before any diff', async () => {
    const execute = vi.fn();
    const source = new ReviewDiffSource({
      git: { execute },
      isRepositoryTop: () => Promise.resolve(true),
      mergeBase: () => Promise.resolve(undefined),
    });
    await expect(
      source.getDiff({ rootKey: 'workspace-1', source: 'branch', baseBranch: 'gone' }),
    ).rejects.toThrow('No common commit with gone was found.');
    expect(execute).not.toHaveBeenCalled();
  });

  it('refuses a folder inside a repository, before any diff, so no path is wrong', async () => {
    const { execute, top, source } = setup(change);
    top.mockResolvedValueOnce(false);

    await expect(source.getDiff({ rootKey: 'workspace-1', source: 'uncommitted' })).rejects.toThrow(
      'Open the top folder of the repository',
    );
    expect(execute).not.toHaveBeenCalled();
  });

  it('says when the change was too large to read whole', async () => {
    const { source } = setup(change + ' '.repeat(1_048_576));
    const result = await source.getDiff({ rootKey: 'workspace-1', source: 'uncommitted' });
    expect(result.truncated).toBe(true);
  });
});
