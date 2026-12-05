import { describe, expect, it, vi } from 'vitest';

import {
  MergeConflictService,
  type MergeConflictFilePort,
  type MergeConflictGitPort,
  type MergeConflictResolverPort,
} from '../../src/services/merge-conflict-service';

import type { ConflictHunk, ConflictProposal } from '../../src/core/merge-conflict.types';

const oneHunkFile = ['<<<<<<< HEAD', 'our line', '=======', 'their line', '>>>>>>> feature'].join(
  '\n',
);

function gitPort(conflictedFiles: readonly string[]): MergeConflictGitPort {
  return { listConflictedFiles: vi.fn().mockResolvedValue(conflictedFiles) };
}

function filePort(contentByPath: Readonly<Record<string, string>>): MergeConflictFilePort {
  return {
    readWorkingTreeFile: vi.fn(async (_rootKey: string, filePath: string) => {
      const content = contentByPath[filePath];
      if (content === undefined) throw new Error(`No fixture content for ${filePath}`);
      return content;
    }),
  };
}

function acceptingResolver(reason = 'took theirs'): MergeConflictResolverPort {
  return {
    propose: vi.fn(async (hunk: ConflictHunk): Promise<ConflictProposal> => ({
      hunkId: hunk.id,
      resolvedText: hunk.theirs,
      reason,
      confidence: 'medium',
    })),
  };
}

describe('MergeConflictService.review', () => {
  it('proposes one resolution per hunk and builds a reviewed edit plan', async () => {
    const git = gitPort(['src/a.ts']);
    const files = filePort({ 'src/a.ts': oneHunkFile });
    const resolver = acceptingResolver('kept the feature branch change');
    const service = new MergeConflictService(git, files, resolver);

    const review = await service.review('workspace');

    expect(review.files).toEqual([
      {
        filePath: 'src/a.ts',
        status: 'proposed',
        proposals: [
          {
            hunkId: 'src/a.ts#1',
            resolvedText: 'their line',
            reason: 'kept the feature branch change',
            confidence: 'medium',
          },
        ],
      },
    ]);
    expect(review.plan).toEqual({
      summary: 'Resolve 1 merge conflict',
      files: [
        { rootKey: 'workspace', path: 'src/a.ts', operation: 'update', content: 'their line' },
      ],
    });
    expect(resolver.propose).toHaveBeenCalledTimes(1);
  });

  it('refuses a file when the resolver declines one of its hunks', async () => {
    const twoHunkFile = [oneHunkFile, 'between', oneHunkFile.replace('feature', 'other')].join(
      '\n',
    );
    const git = gitPort(['src/b.ts']);
    const files = filePort({ 'src/b.ts': twoHunkFile });
    let calls = 0;
    const resolver: MergeConflictResolverPort = {
      propose: vi.fn(async (hunk: ConflictHunk): Promise<ConflictProposal | undefined> => {
        calls += 1;
        // The second hunk the resolver is asked about is declined.
        if (calls === 2) return undefined;
        return { hunkId: hunk.id, resolvedText: hunk.theirs, reason: 'ok', confidence: 'low' };
      }),
    };
    const service = new MergeConflictService(git, files, resolver);

    const review = await service.review('workspace');

    expect(review.files).toEqual([
      { filePath: 'src/b.ts', status: 'refused', reason: 'missing-resolution' },
    ]);
    expect(review.plan).toBeUndefined();
  });

  it('reports a parse failure as a refusal without ever asking the resolver', async () => {
    const git = gitPort(['src/c.ts']);
    const files = filePort({ 'src/c.ts': 'no markers here' });
    const resolver = acceptingResolver();
    const service = new MergeConflictService(git, files, resolver);

    const review = await service.review('workspace');

    expect(review.files).toEqual([
      { filePath: 'src/c.ts', status: 'refused', reason: 'no-conflicts' },
    ]);
    expect(review.plan).toBeUndefined();
    expect(resolver.propose).not.toHaveBeenCalled();
  });

  it('reports no files and no plan when Git lists no conflicts', async () => {
    const service = new MergeConflictService(gitPort([]), filePort({}), acceptingResolver());

    const review = await service.review('workspace');

    expect(review).toEqual({ files: [] });
  });

  it('never calls anything but the read-only conflict listing on its Git port', async () => {
    // The port type itself has no write method to call — this asserts the
    // one method it does have is read-only in effect: it is called exactly
    // once, with no arguments capable of mutating anything.
    const listConflictedFiles = vi.fn().mockResolvedValue(['src/a.ts']);
    const files = filePort({ 'src/a.ts': oneHunkFile });
    const service = new MergeConflictService({ listConflictedFiles }, files, acceptingResolver());

    await service.review('workspace');

    expect(listConflictedFiles).toHaveBeenCalledTimes(1);
    expect(listConflictedFiles).toHaveBeenCalledWith('workspace', undefined);
  });
});
