import { describe, expect, it, vi } from 'vitest';

import { AppliedFeed } from '../../src/core/applied-feed';
import { SafeEditService } from '../../src/services/safe-edit-service';

describe('AppliedFeed', () => {
  it('waits for every listener and survives one that throws', async () => {
    const feed = new AppliedFeed<number>();
    const seen: number[] = [];
    feed.subscribe(() => {
      throw new Error('broken listener');
    });
    const subscription = feed.subscribe(async (value) => {
      await Promise.resolve();
      seen.push(value);
    });
    await feed.announce(1);
    subscription.dispose();
    await feed.announce(2);
    expect(seen).toEqual([1]);
  });
});

describe('SafeEditService.onDidApply', () => {
  const plan = {
    summary: 'Update a',
    files: [{ path: 'a.ts', operation: 'update' as const, content: 'new' }],
  };

  it.each([
    [true, 1],
    [false, 0],
  ])('announces only an edit that was written (%s)', async (applied, calls) => {
    const listener = vi.fn();
    const service = new SafeEditService(
      {
        isTrusted: () => true,
        preview: async () => ({
          workspaceFolderUri: 'file:///one',
          previews: [{ path: 'a.ts', before: 'old', after: 'new' }],
        }),
        applyAtomically: async () => applied,
      },
      async () => true,
    );
    service.onDidApply.subscribe(listener);
    await service.previewAndApply(plan);
    expect(listener).toHaveBeenCalledTimes(calls);
  });
});
