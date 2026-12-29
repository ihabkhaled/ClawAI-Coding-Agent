import { describe, expect, it, vi } from 'vitest';

import { RuntimeStudioRuns } from '../../src/services/runtime-studio-runs';

import type { RuntimeRunService } from '../../src/services/runtime-run-service';
import type { RuntimeStudioInput } from '../../src/services/runtime-studio.types';

const input = (requestId: string): RuntimeStudioInput => ({ requestId }) as RuntimeStudioInput;
const service = (): RuntimeRunService & { cancel: ReturnType<typeof vi.fn> } =>
  ({ cancel: vi.fn(async () => undefined) }) as never;

describe('several runs in one window', () => {
  it('keeps each run apart and cancels only the one asked', async () => {
    const runs = new RuntimeStudioRuns();
    const [a, b] = [input('a'), input('b')];
    const [first, second] = [service(), service()];
    runs.begin(a);
    runs.begin(b);
    runs.attach(first, 'run-a', a);
    runs.attach(second, 'run-b', b);
    expect(runs.inputOf('run-a')).toBe(a);
    expect(runs.inputOf('run-b')).toBe(b);
    await runs.cancel('run-b');
    expect(second.cancel).toHaveBeenCalledTimes(1);
    expect(first.cancel).not.toHaveBeenCalled();
    await runs.cancelAll();
    expect(first.cancel).toHaveBeenCalledTimes(1);
  });

  it('frees the files of a run that ended, for the other run', () => {
    const runs = new RuntimeStudioRuns();
    const [a, b] = [input('a'), input('b')];
    runs.begin(a);
    runs.begin(b);
    runs.attach(service(), 'run-a', a);
    runs.attach(service(), 'run-b', b);
    expect(runs.leases.acquire('run-a', 'x.ts')).toBe('granted');
    expect(runs.leases.acquire('run-b', 'x.ts')).toEqual({ held: true, owner: 'run-a' });
    runs.end(a);
    expect(runs.leases.acquire('run-b', 'x.ts')).toBe('granted');
    expect(runs.count).toBe(1);
  });

  it('refuses the same request twice, and an unknown run answers for the newest', () => {
    const runs = new RuntimeStudioRuns();
    const a = input('a');
    runs.begin(a);
    expect(() => {
      runs.begin(a);
    }).toThrow(/already running/u);
    expect(runs.inputOf('sub-agent-run')).toBe(a);
  });

  it('counts a helper as the conversation that started it, not as the newest one', async () => {
    const runs = new RuntimeStudioRuns();
    const [a, b] = [input('a'), input('b')];
    let secondStarted = (): void => undefined;
    const started = new Promise<void>((resolve) => {
      secondStarted = resolve;
    });
    let releaseSecond = (): void => undefined;
    const hold = new Promise<void>((resolve) => {
      releaseSecond = resolve;
    });
    const first = runs.during(a, async () => {
      runs.attach(service(), 'run-a', a);
      expect(runs.leases.acquire('run-a', 'x.ts')).toBe('granted');
      await started;
      expect(runs.newestRunId()).toBe('run-b');
      expect(runs.ownerOf('helper-1')).toBe('run-a');
      expect(runs.inputOf('helper-1')).toBe(a);
      expect(runs.leases.holderOf('helper-1')).toBe('run-a');
    });
    const second = runs.during(b, async () => {
      runs.attach(service(), 'run-b', b);
      secondStarted();
      expect(runs.leases.holderOf('helper-2')).toBe('run-b');
      await hold;
    });
    await first;
    expect(runs.count).toBe(1);
    expect(runs.leases.acquire('run-b', 'x.ts')).toBe('granted');
    releaseSecond();
    await second;
    expect(runs.count).toBe(0);
  });
});

describe('a resumed run and another conversation', () => {
  it('answers for the resumed request even when a newer one is running', async () => {
    const runs = new RuntimeStudioRuns();
    const resumed = { requestId: 'resumed' } as never;
    const newer = { requestId: 'newer' } as never;

    await runs.within(resumed, async () => {
      runs.attach({} as never, 'run-resumed', resumed);
      runs.begin(newer);

      expect(runs.inputOf()).toBe(resumed);
    });
  });
});

describe('a Plan run', () => {
  it('stays Plan for itself and its helpers, and leaves the other run alone', async () => {
    const runs = new RuntimeStudioRuns();
    const [a, b] = [input('a'), input('b')];
    runs.pinPlan(a);
    runs.begin(b);
    runs.attach(service(), 'run-b', b);
    await runs.during(a, async () => {
      runs.attach(service(), 'run-a', a);
      expect(runs.isPlanRun('run-a')).toBe(true);
      expect(runs.isPlanRun('helper-of-a')).toBe(true);
      expect(runs.isPlanRun()).toBe(true);
      expect(runs.isPlanRun('run-b')).toBe(false);
    });
  });
});
