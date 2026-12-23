import { describe, expect, it, vi } from 'vitest';

import {
  MAX_CONFLICT_FILES_PER_REVIEW,
  MAX_CONFLICT_HUNKS_PER_REVIEW,
} from '../../src/core/merge-conflict.constants';
import { MergeConflictService } from '../../src/services/merge-conflict-service';
import { fakeAwsKeyId } from '../helpers/fake-secrets';

import type { ConflictHunk, ConflictProposal } from '../../src/core/merge-conflict.types';
import type {
  MergeConflictFilePort,
  MergeConflictFileRead,
  MergeConflictGitPort,
  MergeConflictResolverPort,
} from '../../src/services/merge-conflict-service.types';

const oneHunkFile = ['<<<<<<< HEAD', 'our line', '=======', 'their line', '>>>>>>> feature'].join(
  '\n',
);

function gitPort(conflictedFiles: readonly string[]): MergeConflictGitPort {
  return { listConflictedFiles: vi.fn().mockResolvedValue(conflictedFiles) };
}

function filePort(
  contentByPath: Readonly<Record<string, string>>,
  excluded: readonly string[] = [],
): MergeConflictFilePort {
  return {
    excludedPatterns: vi.fn(async () => excluded),
    readWorkingTreeFile: vi.fn(
      async (_rootKey: string, filePath: string): Promise<MergeConflictFileRead> => {
        const content = contentByPath[filePath];
        return content === undefined ? { ok: false, reason: 'unreadable' } : { ok: true, content };
      },
    ),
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
  it('proposes one resolution per hunk and builds a plan for the selected folder', async () => {
    const resolver = acceptingResolver('kept the feature branch change');
    const onProgress = vi.fn();
    const service = new MergeConflictService(
      gitPort(['src/a.ts']),
      filePort({ 'src/a.ts': oneHunkFile }),
      resolver,
    );

    const review = await service.review('workspace', { onProgress });

    expect(review.files).toMatchObject([
      {
        filePath: 'src/a.ts',
        status: 'proposed',
        proposals: [{ hunkId: 'src/a.ts#1', reason: 'kept the feature branch change' }],
      },
    ]);
    // A rootKey here would name an external output folder and fail the edit.
    expect(review.plan).toEqual({
      summary: 'Resolve merge conflicts in 1 file',
      files: [{ path: 'src/a.ts', operation: 'update', content: 'their line' }],
    });
    expect(onProgress).toHaveBeenCalledWith({ filePath: 'src/a.ts', hunk: 1, hunkCount: 1 });
  });

  it('keeps the answers already paid for when the resolver declines a later hunk', async () => {
    const twoHunks = [oneHunkFile, 'between', oneHunkFile].join('\n');
    const propose = vi
      .fn<MergeConflictResolverPort['propose']>()
      .mockResolvedValueOnce({
        hunkId: 'src/b.ts#1',
        resolvedText: 'x',
        reason: 'ok',
        confidence: 'low',
      })
      .mockResolvedValueOnce(undefined);
    const service = new MergeConflictService(
      gitPort(['src/b.ts']),
      filePort({ 'src/b.ts': twoHunks }),
      { propose },
    );

    const review = await service.review('workspace');

    expect(review.files).toMatchObject([
      { filePath: 'src/b.ts', status: 'proposed', unresolvedHunks: 1 },
    ]);
    // The answered conflict is resolved; the unanswered one keeps its markers.
    expect(review.plan?.files[0]?.content).toContain('<<<<<<< HEAD');
    expect(review.plan?.files[0]?.content).toMatch(/^x\nbetween/u);
  });

  it('refuses the file when not one hunk was answered', async () => {
    const service = new MergeConflictService(
      gitPort(['src/b.ts']),
      filePort({ 'src/b.ts': oneHunkFile }),
      { propose: vi.fn().mockResolvedValue(undefined) },
    );

    expect(await service.review('workspace')).toEqual({
      files: [{ filePath: 'src/b.ts', status: 'refused', reason: 'missing-resolution' }],
    });
  });

  it('reports a file without markers without asking the resolver', async () => {
    const resolver = acceptingResolver();
    const service = new MergeConflictService(
      gitPort(['src/c.ts', 'gone.ts']),
      filePort({ 'src/c.ts': 'no markers here' }),
      resolver,
    );

    expect(await service.review('workspace')).toEqual({
      files: [
        { filePath: 'src/c.ts', status: 'refused', reason: 'no-conflicts' },
        { filePath: 'gone.ts', status: 'refused', reason: 'unreadable' },
      ],
    });
    expect(resolver.propose).not.toHaveBeenCalled();
  });

  it('reports no files and no plan when Git lists no conflicts', async () => {
    const service = new MergeConflictService(gitPort([]), filePort({}), acceptingResolver());

    expect(await service.review('workspace')).toEqual({ files: [] });
  });

  it('never reads a protected, escaping or excluded file', async () => {
    const files = filePort({}, ['generated/**']);
    const service = new MergeConflictService(
      gitPort(['.env', '../outside.ts', 'generated/api.ts']),
      files,
      acceptingResolver(),
    );

    const review = await service.review('workspace');

    expect(review.files).toEqual([
      { filePath: '.env', status: 'refused', reason: 'sensitive' },
      { filePath: '../outside.ts', status: 'refused', reason: 'sensitive' },
      { filePath: 'generated/api.ts', status: 'refused', reason: 'excluded' },
    ]);
    expect(files.readWorkingTreeFile).not.toHaveBeenCalled();
  });

  it('never sends a file whose conflict holds a credential, not even its other hunks', async () => {
    const leaking = oneHunkFile.replace('their line', fakeAwsKeyId('ABCDEFGHIJKLMNOP'));
    const resolver = acceptingResolver();
    const service = new MergeConflictService(
      gitPort(['src/a.ts']),
      filePort({ 'src/a.ts': `${oneHunkFile}\n${leaking}` }),
      resolver,
    );

    const review = await service.review('workspace');

    expect(review.files).toEqual([
      { filePath: 'src/a.ts', status: 'refused', reason: 'sensitive' },
    ]);
    expect(resolver.propose).not.toHaveBeenCalled();
  });

  it('drops a file that changed while the model was working', async () => {
    const files = filePort({});
    vi.mocked(files.readWorkingTreeFile)
      .mockResolvedValueOnce({ ok: true, content: oneHunkFile })
      .mockResolvedValueOnce({ ok: true, content: 'resolved by hand' });
    const service = new MergeConflictService(gitPort(['src/a.ts']), files, acceptingResolver());

    expect(await service.review('workspace')).toEqual({
      files: [{ filePath: 'src/a.ts', status: 'refused', reason: 'changed' }],
    });
  });

  it('caps the files of one run and names the rest', async () => {
    const paths = Array.from(
      { length: MAX_CONFLICT_FILES_PER_REVIEW + 1 },
      (_value, index) => `src/f${String(index)}.ts`,
    );
    const contents = Object.fromEntries(paths.map((path) => [path, oneHunkFile]));
    const service = new MergeConflictService(
      gitPort(paths),
      filePort(contents),
      acceptingResolver(),
    );

    const review = await service.review('workspace');

    expect(review.plan?.files).toHaveLength(MAX_CONFLICT_FILES_PER_REVIEW);
    expect(review.files.at(-1)).toMatchObject({ status: 'refused', reason: 'limit' });
  });

  it('caps the model questions of one run', async () => {
    const forty = Array.from({ length: 40 }, () => oneHunkFile).join('\n');
    const resolver = acceptingResolver();
    const service = new MergeConflictService(
      gitPort(['a.ts', 'b.ts']),
      filePort({ 'a.ts': forty, 'b.ts': forty }),
      resolver,
    );

    const review = await service.review('workspace');

    expect(review.files[1]).toMatchObject({ status: 'refused', reason: 'limit' });
    expect(vi.mocked(resolver.propose).mock.calls.length).toBeLessThanOrEqual(
      MAX_CONFLICT_HUNKS_PER_REVIEW,
    );
  });

  it('stops before the next question once cancelled', async () => {
    const abort = new AbortController();
    const propose = vi.fn(async (hunk: ConflictHunk): Promise<ConflictProposal> => {
      abort.abort();
      return { hunkId: hunk.id, resolvedText: 'x', reason: 'ok', confidence: 'low' };
    });
    const service = new MergeConflictService(
      gitPort(['a.ts', 'b.ts']),
      filePort({ 'a.ts': oneHunkFile, 'b.ts': oneHunkFile }),
      { propose },
    );

    await expect(service.review('workspace', { signal: abort.signal })).rejects.toThrow();
    expect(propose).toHaveBeenCalledOnce();
  });
});
