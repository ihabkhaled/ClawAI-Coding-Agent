import { afterEach, describe, expect, it, vi } from 'vitest';

import { backoffMs } from '../../src/core/retry-classifier';
import { FileLeaseManager } from '../../src/services/file-lease-manager';
import { SubAgentCoordinatorService } from '../../src/services/sub-agent-coordinator-service';
import {
  failedOutcome,
  subAgentEpochs,
  subAgentTask,
  successfulOutcome,
} from '../helpers/sub-agent';

import type { SubAgentOutcome, SubAgentTask } from '../../src/core/multi-agent-dag';
import type { SubAgentRetryTiming } from '../../src/services/sub-agent-coordinator-service.types';

const TRANSIENT = 'Nested runtime failed: none (CLOUD_PROVIDER_EMPTY_RESPONSE)';
const MIDDLE = (): number => 0.5;

interface Wait {
  readonly delayMs: number;
  readonly done: () => void;
  state: 'pending' | 'fired' | 'cancelled';
}

/** A timer the test fires by hand. */
function manualTiming() {
  let now = 0;
  const waits: Wait[] = [];
  const timing: SubAgentRetryTiming = {
    now: () => now,
    random: MIDDLE,
    schedule: (delayMs, done) => {
      const wait: Wait = { delayMs, done, state: 'pending' };
      waits.push(wait);
      return () => {
        if (wait.state === 'pending') wait.state = 'cancelled';
      };
    },
  };
  const pending = (): Wait[] => waits.filter((wait) => wait.state === 'pending');
  return {
    timing,
    waits,
    pending,
    fire: (): void => {
      const [wait] = pending();
      if (wait === undefined) throw new Error('No retry is waiting');
      wait.state = 'fired';
      now += wait.delayMs;
      wait.done();
    },
  };
}

const turn = (): Promise<void> =>
  new Promise((resolve) => {
    setImmediate(resolve);
  });

async function waitingForRetry(pending: () => readonly unknown[]): Promise<void> {
  await vi.waitFor(() => {
    expect(pending()).toHaveLength(1);
  });
}

function retryable(
  taskId: string,
  overrides: Partial<SubAgentTask['budget']> = {},
  seams: readonly string[] = [],
): SubAgentTask {
  const base = subAgentTask(taskId, [], [`src/${taskId}.ts`], 'implementer');
  return {
    ...base,
    integrationSeams: [...seams],
    budget: { ...base.budget, maxRetries: 3, maxRuntimeMs: 600_000, ...overrides },
  };
}

function graph(tasks: readonly SubAgentTask[], maxConcurrency = 1) {
  return {
    graphId: 'graph-retry-backoff',
    parentRunId: 'runtime-parent-0001',
    maxConcurrency,
    tasks,
  };
}

/** Fails the named task transiently `failures` times, then succeeds. */
function flakyExecutor(failing: string, failures: number) {
  let failed = 0;
  return vi.fn(async (task: SubAgentTask): Promise<SubAgentOutcome> => {
    if (task.taskId === failing && failed < failures) {
      failed += 1;
      return { ...failedOutcome(task.taskId, TRANSIENT), tokens: 40, toolCalls: 3 };
    }
    return successfulOutcome(task.taskId);
  });
}

function coordinator(
  execute: (
    task: SubAgentTask,
    steering: () => readonly string[],
    signal: AbortSignal,
  ) => Promise<SubAgentOutcome>,
  timing?: SubAgentRetryTiming,
  observer = { status: vi.fn(), outcome: vi.fn() },
  epochs: () => SubAgentTask['epochs'] = () => subAgentEpochs,
): SubAgentCoordinatorService {
  return new SubAgentCoordinatorService(
    { execute },
    new FileLeaseManager(),
    epochs,
    observer,
    undefined,
    timing,
  );
}

afterEach(() => {
  vi.useRealTimers();
});

describe('sub-agent retry backoff', () => {
  it('waits the shared backoff before each retry, longer the second time', async () => {
    const clock = manualTiming();
    const execute = flakyExecutor('lane-a', 2);
    const run = coordinator(execute, clock.timing).run(graph([retryable('lane-a')]));

    await waitingForRetry(clock.pending);
    await turn();
    expect(execute).toHaveBeenCalledTimes(1);
    clock.fire();
    await waitingForRetry(clock.pending);
    expect(execute).toHaveBeenCalledTimes(2);
    clock.fire();

    await expect(run).resolves.toMatchObject([{ status: 'succeeded', attempts: 3 }]);
    expect(clock.waits.map((wait) => wait.delayMs)).toEqual([
      backoffMs(1, MIDDLE),
      backoffMs(2, MIDDLE),
    ]);
  });

  it('never waits longer than half of the time the task has left', async () => {
    const clock = manualTiming();
    const run = coordinator(flakyExecutor('lane-a', 1), clock.timing).run(
      graph([retryable('lane-a', { maxRuntimeMs: 1_000 })]),
    );

    await waitingForRetry(clock.pending);
    expect(clock.waits[0]?.delayMs).toBe(500);
    clock.fire();

    await expect(run).resolves.toMatchObject([{ status: 'succeeded' }]);
  });

  it.each([
    [
      'cancel',
      (service: SubAgentCoordinatorService) => {
        service.cancel('lane-a');
      },
    ],
    [
      'cancelAll',
      (service: SubAgentCoordinatorService) => {
        service.cancelAll();
      },
    ],
  ])('%s during the wait stops the timer and never restarts the agent', async (_name, stop) => {
    const clock = manualTiming();
    const execute = flakyExecutor('lane-a', 1);
    const service = coordinator(execute, clock.timing);
    const run = service.run(graph([retryable('lane-a')]));
    await waitingForRetry(clock.pending);

    stop(service);

    await expect(run).resolves.toMatchObject([
      // What the attempt before the wait spent is still reported.
      { status: 'cancelled', attempts: 1, tokens: 40, toolCalls: 3 },
    ]);
    expect(clock.waits.map((wait) => wait.state)).toEqual(['cancelled']);
    // Even a timer that fires anyway has nothing left to restart.
    clock.waits[0]?.done();
    await turn();
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it('aborting the graph during the wait leaves no timer and no second attempt', async () => {
    const clock = manualTiming();
    const execute = flakyExecutor('lane-a', 1);
    const controller = new AbortController();
    const run = coordinator(execute, clock.timing).run(
      graph([retryable('lane-a')]),
      controller.signal,
    );
    await waitingForRetry(clock.pending);

    controller.abort(new Error('stopped by the user'));

    await expect(run).resolves.toMatchObject([{ status: 'cancelled' }]);
    expect(clock.pending()).toHaveLength(0);
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it('leaves no timer behind when the graph run itself fails during the wait', async () => {
    const clock = manualTiming();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const flaky = flakyExecutor('lane-a', 1);
    const execute = async (task: SubAgentTask): Promise<SubAgentOutcome> => {
      if (task.taskId !== 'lane-b') return flaky(task);
      await gate;
      return { ...failedOutcome(task.taskId, 'Refused'), status: 'blocked' };
    };
    const observer = {
      status: vi.fn((taskId: string) => {
        if (taskId === 'lane-c') throw new Error('observer broke');
      }),
      outcome: vi.fn(),
    };
    const dependent = { ...retryable('lane-c'), dependencies: ['lane-b'] };
    const run = coordinator(execute, clock.timing, observer).run(
      graph([retryable('lane-a'), retryable('lane-b'), dependent], 2),
    );
    const failure = expect(run).rejects.toThrow('observer broke');
    await waitingForRetry(clock.pending);

    release();

    await failure;
    expect(clock.pending()).toHaveLength(0);
  });

  it('never leaves a second timer armed when announcing the retry throws', async () => {
    const clock = manualTiming();
    let announced = 0;
    const observer = {
      status: vi.fn((_taskId: string, status: string) => {
        if (status !== 'queued') return;
        announced += 1;
        if (announced === 1) throw new Error('observer broke');
      }),
      outcome: vi.fn(),
    };
    const readOnly = subAgentTask('inspect-code', [], [], 'explorer');
    const execute = flakyExecutor('inspect-code', 1);
    const run = coordinator(execute, clock.timing, observer).run(
      graph([{ ...readOnly, budget: { ...readOnly.budget, maxRetries: 3 } }]),
    );

    await vi.waitFor(() => {
      expect(clock.waits).toHaveLength(2);
    });
    expect(clock.pending()).toHaveLength(1);
    clock.fire();

    await expect(run).resolves.toMatchObject([{ status: 'succeeded' }]);
    expect(clock.pending()).toHaveLength(0);
  });

  it('keeps its slot while waiting, so a task sharing its seam is not blocked', async () => {
    const clock = manualTiming();
    const execute = flakyExecutor('lane-a', 1);
    const run = coordinator(execute, clock.timing).run(
      graph([retryable('lane-a', {}, ['api']), retryable('lane-b', {}, ['api'])]),
    );
    await waitingForRetry(clock.pending);
    await turn();
    expect(execute.mock.calls.map(([task]) => task.taskId)).toEqual(['lane-a']);

    clock.fire();

    await expect(run).resolves.toMatchObject([{ status: 'succeeded' }, { status: 'succeeded' }]);
  });

  it('lets an independent task use a free slot during the wait', async () => {
    const clock = manualTiming();
    const execute = flakyExecutor('lane-a', 1);
    const run = coordinator(execute, clock.timing).run(
      graph([retryable('lane-a'), retryable('lane-b')], 2),
    );
    await waitingForRetry(clock.pending);
    await vi.waitFor(() => {
      expect(execute).toHaveBeenCalledTimes(2);
    });

    clock.fire();

    await expect(run).resolves.toHaveLength(2);
  });

  it('does not start a paused retry until the graph is resumed', async () => {
    const clock = manualTiming();
    const execute = flakyExecutor('lane-a', 1);
    const service = coordinator(execute, clock.timing);
    const run = service.run(graph([retryable('lane-a')]));
    await waitingForRetry(clock.pending);

    service.pause();
    clock.fire();
    await turn();
    expect(execute).toHaveBeenCalledTimes(1);
    service.resume();

    await expect(run).resolves.toMatchObject([{ status: 'succeeded' }]);
  });

  it('does not retry when the identity changed during the wait, and keeps the spend', async () => {
    const clock = manualTiming();
    const execute = flakyExecutor('lane-a', 1);
    let epochs = subAgentEpochs;
    const run = coordinator(execute, clock.timing, undefined, () => epochs).run(
      graph([retryable('lane-a')]),
    );
    await waitingForRetry(clock.pending);

    epochs = { ...subAgentEpochs, account: 99 };
    clock.fire();

    await expect(run).resolves.toMatchObject([{ status: 'blocked', tokens: 40, attempts: 1 }]);
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it('schedules no wait when the task is cancelled while its attempt runs', async () => {
    const clock = manualTiming();
    const holder: { service?: SubAgentCoordinatorService } = {};
    const execute = vi.fn(async (task: SubAgentTask) => {
      holder.service?.cancel(task.taskId);
      return failedOutcome(task.taskId, TRANSIENT);
    });
    holder.service = coordinator(execute, clock.timing);

    await holder.service.run(graph([retryable('lane-a')]));

    expect(clock.waits).toHaveLength(0);
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it.each([
    'Workspace context access was not approved.',
    'Nested runtime failed: The user denied this effect. (USER_DENIED)',
    'ClawAI command execution was cancelled.',
  ])('never retries a refusal or cancellation: %s', async (message) => {
    const clock = manualTiming();
    const execute = vi.fn(async () => Promise.reject(new Error(message)));
    const readOnly = subAgentTask('inspect-code', [], [], 'explorer');

    const [outcome] = await coordinator(execute, clock.timing).run(
      graph([{ ...readOnly, budget: { ...readOnly.budget, maxRetries: 3 } }]),
    );

    expect(execute).toHaveBeenCalledTimes(1);
    expect(clock.waits).toHaveLength(0);
    expect(outcome?.status).toBe('failed');
  });

  it('uses real timers by default, and cancelling leaves none armed', async () => {
    vi.useFakeTimers();
    const execute = flakyExecutor('lane-a', 5);
    const service = coordinator(execute);
    const run = service.run(graph([retryable('lane-a')]));

    // backoffMs(1) is 1,000 ms with a quarter of jitter either way.
    await vi.advanceTimersByTimeAsync(700);
    expect(execute).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(600);
    expect(execute).toHaveBeenCalledTimes(2);

    service.cancelAll();

    await expect(run).resolves.toMatchObject([{ status: 'cancelled' }]);
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(execute).toHaveBeenCalledTimes(2);
  });
});
