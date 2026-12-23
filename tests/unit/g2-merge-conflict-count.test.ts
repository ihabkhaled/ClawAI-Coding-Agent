import { describe, expect, it, vi } from 'vitest';

import { MergeConflictService } from '../../src/services/merge-conflict-service';

import type { ConflictHunk, ConflictProposal } from '../../src/core/merge-conflict.types';
import type { MergeConflictResolverPort } from '../../src/services/merge-conflict-service.types';

const hunk = ['<<<<<<< HEAD', 'our line', '=======', 'their line', '>>>>>>> feature'].join('\n');
const twoFiles = { 'src/a.ts': `${hunk}\nmid\n${hunk}`, 'src/b.ts': hunk };

function service(resolver: MergeConflictResolverPort) {
  return new MergeConflictService(
    { listConflictedFiles: vi.fn().mockResolvedValue(Object.keys(twoFiles)) },
    {
      excludedPatterns: vi.fn(async () => []),
      readWorkingTreeFile: vi.fn(async (_root: string, path: string) => ({
        ok: true as const,
        content: twoFiles[path as keyof typeof twoFiles],
      })),
    },
    resolver,
  );
}

const accepting: MergeConflictResolverPort = {
  propose: vi.fn(async (item: ConflictHunk): Promise<ConflictProposal> => ({
    hunkId: item.id,
    resolvedText: item.theirs,
    reason: 'took theirs',
    confidence: 'high',
  })),
};

describe('merge conflicts say how many questions they will ask', () => {
  it('hands over the exact count before any question and asks none when declined', async () => {
    const propose = vi.fn(accepting.propose);
    const confirmQuestions = vi.fn(async () => false);

    const review = await service({ propose }).review('workspace', { confirmQuestions });

    expect(confirmQuestions).toHaveBeenCalledTimes(1);
    expect(confirmQuestions).toHaveBeenCalledWith(3);
    expect(propose).not.toHaveBeenCalled();
    expect(review).toEqual({ files: [], declined: true });
  });

  it('asks every question once the person says yes', async () => {
    const propose = vi.fn(accepting.propose);

    const review = await service({ propose }).review('workspace', {
      confirmQuestions: async () => true,
    });

    expect(propose).toHaveBeenCalledTimes(3);
    expect(review.files.every((file) => file.status === 'proposed')).toBe(true);
  });

  it('keeps the paid answers of a file when a later conflict gets none', async () => {
    const propose = vi
      .fn<MergeConflictResolverPort['propose']>()
      .mockImplementationOnce(accepting.propose)
      .mockResolvedValueOnce(undefined)
      .mockImplementation(accepting.propose);

    const review = await service({ propose }).review('workspace');

    expect(review.files[0]).toMatchObject({ status: 'proposed', unresolvedHunks: 1 });
    expect(review.files[1]).toMatchObject({ status: 'proposed' });
    expect(review.plan?.files).toHaveLength(2);
  });
});
