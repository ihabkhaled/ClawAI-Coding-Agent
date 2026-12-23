import { describe, expect, it, vi } from 'vitest';

import { withAfterToolReport } from '../../src/services/runtime-after-tool';

const signal = new AbortController().signal;

describe('withAfterToolReport', () => {
  it('adds the failure after what the tool said', async () => {
    const run = vi.fn(() =>
      Promise.resolve({ blocked: false, reason: 'x', detail: 'CHECK FAILED' }),
    );

    const outcome = await withAfterToolReport(
      { run },
      { toolName: 'workspace.files' },
      { status: 'succeeded', modelText: 'Edited a.ts.' },
      signal,
    );

    expect(outcome.modelText).toBe('Edited a.ts.\n\nCHECK FAILED');
    expect(run).toHaveBeenCalledWith('after-tool', 'workspace.files', signal);
  });

  it('leaves the result alone when the command passed', async () => {
    const run = vi.fn(() => Promise.resolve({ blocked: false, reason: 'passed' }));
    const done = { status: 'succeeded', modelText: 'Edited a.ts.' };

    await expect(withAfterToolReport({ run }, { toolName: 't' }, done, signal)).resolves.toBe(done);
  });

  it('runs nothing after a call that failed', async () => {
    const run = vi.fn(() => Promise.resolve({ blocked: false, reason: 'passed' }));

    await withAfterToolReport({ run }, { toolName: 't' }, { status: 'failed' }, signal);

    expect(run).not.toHaveBeenCalled();
  });

  it('is a cancel, not a report, when the run was stopped meanwhile', async () => {
    const controller = new AbortController();
    const run = vi.fn(() => {
      controller.abort();
      return Promise.resolve({ blocked: false, reason: 'x', detail: 'late' });
    });

    await expect(
      withAfterToolReport({ run }, { toolName: 't' }, { status: 'succeeded' }, controller.signal),
    ).rejects.toThrow();
  });
});
