import { afterEach, describe, expect, it, vi } from 'vitest';

import { JOURNAL_SAVE_TIMEOUT_MS, RUN_STOP_GRACE_MS } from '../../src/core/stop-grace.constants';
import { GenerationScheduler } from '../../src/services/generation-scheduler';
import { startUnlessStopped } from '../../src/services/runtime-abandoned-start';
import { RuntimeEventStreamService } from '../../src/services/runtime-event-stream-service';
import { RuntimeJournalTracker } from '../../src/services/runtime-journal-tracker';

const hang = <T = void>(): Promise<T> => new Promise<T>(() => undefined);

function scheduler(before: () => Promise<void> = async () => undefined) {
  const hooks = {
    after: vi.fn(async () => undefined),
    before: vi.fn(before),
    failed: vi.fn(async () => undefined),
    queueChanged: vi.fn(),
    settled: vi.fn(),
  };
  return { hooks, subject: new GenerationScheduler(hooks) };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('a stalled run can be stopped', () => {
  it.each([
    ['the action', async () => undefined, () => hang()],
    ['the preparation', () => hang(), async () => undefined],
  ])('frees the lane after the grace when %s ignores Stop', async (_name, before, action) => {
    vi.useFakeTimers();
    const { hooks, subject } = scheduler(before);
    const done = subject.enqueue('r1', 'agent', 'p', action, {
      concurrencyKey: 'a',
      modelLabel: 'm',
    });
    await vi.advanceTimersByTimeAsync(0);
    subject.cancel('r1');
    await vi.advanceTimersByTimeAsync(RUN_STOP_GRACE_MS - 1);
    expect(hooks.settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await done;
    expect(hooks.settled).toHaveBeenCalledWith('r1');
    expect(hooks.failed).not.toHaveBeenCalled();
    expect(hooks.after).not.toHaveBeenCalled();
  });

  it('ends the stream follow on Stop while an event is still being saved', async () => {
    const frame = {
      schemaVersion: '2.0',
      epochs: { account: 1, workspace: 1, target: 1, policy: 1 },
      eventId: 'event-id-0001',
      runId: 'run-id-0001',
      sequence: 0,
      sensitivity: 'sensitive-redacted',
      timestamp: '2026-08-02T10:00:00.000Z',
      type: 'run.started',
      visibility: 'user',
      payload: {},
    };
    const transport = {
      openStream: async () => new Response(`data: ${JSON.stringify(frame)}\n\n`),
    };
    const controller = new AbortController();
    const onEvent = vi.fn(() => hang());
    const follow = new RuntimeEventStreamService(transport as never).follow(
      'run-id-0001',
      {} as never,
      { onEvent },
      controller.signal,
    );
    await vi.waitFor(() => {
      expect(onEvent).toHaveBeenCalled();
    });
    controller.abort(new Error('stopped'));
    await expect(follow).rejects.toThrow('stopped');
  });

  it('gives a hung journal save a bounded time and lets the next one through', async () => {
    vi.useFakeTimers();
    const save = vi.fn(async () => undefined).mockImplementationOnce(() => hang<undefined>());
    const tracker = new RuntimeJournalTracker({ save });
    const first = expect(
      tracker.start({
        runId: 'runtime:journal-test',
        threadId: 'thread:journal-test',
        goal: 'g',
        policySnapshotHash: `sha256:${'1'.repeat(64)}`,
        capabilitySnapshotHash: `sha256:${'2'.repeat(64)}`,
        fingerprints: {
          account: 'account:test',
          workspace: 'workspace:test',
          target: 'target:workspace',
          policy: 'policy:test',
          files: `sha256:${'3'.repeat(64)}`,
          gitHead: 'a'.repeat(40),
        },
        budget: {},
        createdAt: '2026-08-02T12:00:00.000Z',
      }),
    ).rejects.toThrow('timed out');
    await vi.advanceTimersByTimeAsync(JOURNAL_SAVE_TIMEOUT_MS);
    await first;
    await tracker.record({
      runId: 'runtime:journal-test',
      sequence: 0,
      type: 'run.completed',
      payload: {},
    } as never);
    expect(save).toHaveBeenCalledTimes(2);
  });

  function journalStart() {
    return {
      runId: 'runtime:journal-test',
      threadId: 'thread:journal-test',
      goal: 'g',
      policySnapshotHash: `sha256:${'1'.repeat(64)}`,
      capabilitySnapshotHash: `sha256:${'2'.repeat(64)}`,
      fingerprints: {
        account: 'account:test',
        workspace: 'workspace:test',
        target: 'target:workspace',
        policy: 'policy:test',
        files: `sha256:${'3'.repeat(64)}`,
        gitHead: 'a'.repeat(40),
      },
      budget: {},
      createdAt: '2026-08-02T12:00:00.000Z',
    };
  }

  const completed = {
    runId: 'runtime:journal-test',
    sequence: 0,
    type: 'run.completed',
    payload: {},
  } as never;

  it('writes the newest journal again when an abandoned save lands', async () => {
    vi.useFakeTimers();
    let land: () => void = () => undefined;
    const save = vi
      .fn<(journal: unknown) => Promise<void>>(async () => undefined)
      .mockImplementationOnce(() => new Promise<void>((resolve) => (land = resolve)));
    const tracker = new RuntimeJournalTracker({ save });
    const started = expect(tracker.start(journalStart())).rejects.toThrow('timed out');
    await vi.advanceTimersByTimeAsync(JOURNAL_SAVE_TIMEOUT_MS);
    await started;
    await tracker.record(completed);
    land();
    await vi.advanceTimersByTimeAsync(0);
    await vi.waitFor(() => {
      expect(save).toHaveBeenCalledTimes(3);
    });
    expect(save.mock.calls.at(-1)?.[0]).toMatchObject({ lifecycle: 'completed' });
  });

  it('writes nothing more when the abandoned save rejects', async () => {
    vi.useFakeTimers();
    let land: (error: Error) => void = () => undefined;
    const save = vi
      .fn<(journal: unknown) => Promise<void>>(async () => undefined)
      .mockImplementationOnce(() => new Promise<void>((_resolve, reject) => (land = reject)));
    const tracker = new RuntimeJournalTracker({ save });
    const started = expect(tracker.start(journalStart())).rejects.toThrow('timed out');
    await vi.advanceTimersByTimeAsync(JOURNAL_SAVE_TIMEOUT_MS);
    await started;
    await tracker.record(completed);
    land(new Error('write failed'));
    await vi.advanceTimersByTimeAsync(0);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it('cancels a run that is admitted after the user stopped waiting for it', async () => {
    const controller = new AbortController();
    let admit: (value: string) => void = () => undefined;
    const cancel = vi.fn(async () => undefined);
    const started = startUnlessStopped(
      () => new Promise<string>((resolve) => (admit = resolve)),
      cancel,
      controller.signal,
    );
    controller.abort(new Error('stopped'));
    await expect(started).rejects.toThrow('stopped');
    expect(cancel).not.toHaveBeenCalled();
    admit('receipt');
    await vi.waitFor(() => {
      expect(cancel).toHaveBeenCalledTimes(1);
    });
  });
});
