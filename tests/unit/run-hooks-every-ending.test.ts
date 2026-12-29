import { describe, expect, it, vi } from 'vitest';

// The request runner builds a RuntimeUiProjector, which imports the editor API.
vi.mock('vscode', () => ({ l10n: { t: (message: string) => message } }));

import { lifecycleHookSchema } from '../../src/core/lifecycle-hook';
import { LifecycleHookService } from '../../src/services/lifecycle-hook-service';
import { runQueuedAgent } from '../../src/services/run-queued-agent';
import { runStudioRequest } from '../../src/services/studio-request';

import type { HookEvent } from '../../src/core/lifecycle-hook.types';
import type { RuntimeEvent } from '../../src/core/runtime/runtime-protocol.schemas';
import type { HookRunResult } from '../../src/services/lifecycle-hook.types';
import type { QueuedAgentInput, QueuedAgentParts } from '../../src/services/run-queued-agent.types';
import type { StudioRequest, StudioRequestParts } from '../../src/services/studio-request.types';

const WATCHED: HookEvent[] = ['run-start', 'run-end', 'interrupt'];

function event(type: string, payload: unknown = {}): RuntimeEvent {
  return { type, payload } as unknown as RuntimeEvent;
}

/** The real hook service, with one hook per watched event and a fake command runner. */
function hookHarness(runner?: () => Promise<HookRunResult>) {
  const inputs: Record<string, unknown>[] = [];
  const run = vi.fn(async (spec: { input: string }) => {
    inputs.push(JSON.parse(spec.input) as Record<string, unknown>);
    return runner === undefined ? { exitCode: 0, timedOut: false } : runner();
  });
  const hooks = new LifecycleHookService({
    runner: { run },
    hooks: () => WATCHED.map((name) => lifecycleHookSchema.parse({ event: name, command: 'h' })),
    trusted: () => true,
    log: vi.fn(),
  });
  return { hooks, inputs, run };
}

/** Lets the announced, unawaited hook runs finish, then reads what they were told. */
async function told(inputs: Record<string, unknown>[], count: number): Promise<string[]> {
  await vi.waitFor(() => {
    expect(inputs.length).toBeGreaterThanOrEqual(count);
  });
  // A second turn proves nothing more arrives: "exactly once" is not "at least once".
  await new Promise((resolve) => setTimeout(resolve, 5));
  return inputs.map((input) => String(input.event));
}

function request(signal: AbortSignal = new AbortController().signal): StudioRequest {
  return {
    prompt: 'p',
    attachments: [],
    selection: {},
    requestId: 'r1',
    signal,
  };
}

function v2Parts(
  hooks: LifecycleHookService,
  execute: (options: { onEvent: (event: RuntimeEvent) => void }) => Promise<void>,
): StudioRequestParts {
  return {
    view: () => null,
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    studio: { hooks, execute },
    acquireAttachments: vi.fn(),
    thread: async () => 'thread-1',
  } as unknown as StudioRequestParts;
}

const ENDINGS: [string, RuntimeEvent[], string[]][] = [
  ['completed', [event('run.completed')], ['run-start', 'run-end']],
  [
    'failed',
    [event('run.failed', { reason: { code: 'PROVIDER_ERROR', message: 'x' } })],
    ['run-start', 'interrupt', 'run-end'],
  ],
  ['cancelled', [event('run.cancelled')], ['run-start', 'interrupt', 'run-end']],
  ['blocked', [event('run.blocked')], ['run-start', 'interrupt', 'run-end']],
  ['paused for budget', [event('run.paused')], ['run-start', 'interrupt', 'run-end']],
];

describe('a configured hook is told of every ending exactly once', () => {
  it.each(ENDINGS)('Runtime V2, %s', async (_name, events, expected) => {
    const { hooks, inputs } = hookHarness();
    const parts = v2Parts(hooks, async ({ onEvent }) => {
      for (const next of events) onEvent(next);
    });

    await runStudioRequest(parts, request());

    expect(await told(inputs, expected.length)).toEqual(expected);
    expect(inputs[0]).toEqual({ schemaVersion: 1, event: 'run-start' });
  });

  it('Runtime V2, a thrown error: rethrown, and told once', async () => {
    const { hooks, inputs } = hookHarness();
    const parts = v2Parts(hooks, async () => {
      throw new Error('boom');
    });

    await expect(runStudioRequest(parts, request())).rejects.toThrow('boom');

    expect(await told(inputs, 3)).toEqual(['run-start', 'interrupt', 'run-end']);
    expect(inputs[1]).toMatchObject({ event: 'interrupt', reason: 'error' });
  });

  it('Runtime V2, stopped by the user before the work: told once as a user stop', async () => {
    const { hooks, inputs } = hookHarness();
    const controller = new AbortController();
    controller.abort();
    const execute = vi.fn();

    await expect(
      runStudioRequest(v2Parts(hooks, execute), request(controller.signal)),
    ).rejects.toBeDefined();

    expect(await told(inputs, 3)).toEqual(['run-start', 'interrupt', 'run-end']);
    expect(inputs[1]).toMatchObject({ reason: 'user' });
    expect(execute).not.toHaveBeenCalled();
  });

  it('Runtime V2, budget as a failure code is an interrupt for budget', async () => {
    const { hooks, inputs } = hookHarness();
    const failed = event('run.failed', {
      reason: { code: 'RUNTIME_BUDGET_EXHAUSTED', message: 'spent' },
    });

    await runStudioRequest(
      v2Parts(hooks, async ({ onEvent }) => {
        onEvent(failed);
      }),
      request(),
    );

    await told(inputs, 3);
    expect(inputs[1]).toMatchObject({ event: 'interrupt', reason: 'budget' });
  });

  it('a hook that hangs, crashes or exits non-zero changes nothing about the run', async () => {
    for (const runner of [
      () => new Promise<HookRunResult>(() => undefined),
      () => Promise.reject(new Error('crash')),
      async () => ({ exitCode: 3, timedOut: false }),
    ]) {
      const { hooks, inputs } = hookHarness(runner);
      const done = vi.fn();
      const parts = v2Parts(hooks, async ({ onEvent }) => {
        onEvent(event('run.completed'));
      });

      await runStudioRequest(parts, request()).then(done);

      expect(done).toHaveBeenCalledTimes(1);
      await told(inputs, 1);
    }
  });

  it('a hook service that throws at once never reaches the run', async () => {
    const throwing = {
      emit: () => {
        throw new Error('no hooks');
      },
    };
    const parts = v2Parts(throwing as unknown as LifecycleHookService, async () => undefined);

    await expect(runStudioRequest(parts, request())).resolves.toBeUndefined();
  });

  function legacyParts(hooks: LifecycleHookService, execute: () => Promise<void>) {
    return {
      workflows: { acquireAttachments: vi.fn(), execute, runtimeThread: vi.fn() },
      studio: { hooks, execute: vi.fn() },
      state: { snapshot: { runtime: { protocolSelection: { mode: 'legacy' } } } },
    } as unknown as QueuedAgentParts;
  }

  const legacyInput = {
    queuedInput: { content: 'p', selection: { routingMode: 'AUTO' } },
    requestId: 'r1',
    signal: new AbortController().signal,
  } as unknown as QueuedAgentInput;
  const legacyView = { view: () => null, logger: {} } as never;

  it('legacy path, completed: start then end, once each', async () => {
    const { hooks, inputs } = hookHarness();

    await runQueuedAgent(
      legacyParts(hooks, async () => undefined),
      legacyView,
      legacyInput,
    );

    expect(await told(inputs, 2)).toEqual(['run-start', 'run-end']);
  });

  it('legacy path, failed: start, interrupt for error, end, and the error is rethrown', async () => {
    const { hooks, inputs } = hookHarness();
    const failing = legacyParts(hooks, async () => {
      throw new Error('legacy boom');
    });

    await expect(runQueuedAgent(failing, legacyView, legacyInput)).rejects.toThrow('legacy boom');

    expect(await told(inputs, 3)).toEqual(['run-start', 'interrupt', 'run-end']);
    expect(inputs[1]).toMatchObject({ reason: 'error' });
  });

  it('Runtime V2 through the queue, completed: start then end, once each', async () => {
    const { hooks, inputs } = hookHarness();
    const parts = {
      workflows: { acquireAttachments: vi.fn(), execute: vi.fn(), runtimeThread: async () => 't' },
      studio: {
        hooks,
        execute: async ({ onEvent }: { onEvent: (e: RuntimeEvent) => void }) => {
          onEvent(event('run.completed'));
        },
      },
      state: {
        snapshot: { runtime: { protocolSelection: { mode: 'runtime-v2', descriptor: {} } } },
      },
    } as unknown as QueuedAgentParts;
    const view = {
      view: () => null,
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    } as never;

    await runQueuedAgent(parts, view, legacyInput);

    expect(await told(inputs, 2)).toEqual(['run-start', 'run-end']);
  });
});
