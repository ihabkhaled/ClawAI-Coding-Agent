import { describe, expect, it, vi } from 'vitest';

// The queued runner builds a RuntimeUiProjector, which imports the editor API.
vi.mock('vscode', () => ({ l10n: { t: (message: string) => message } }));

import { createProviderCircuit } from '../../src/core/provider-circuit';
import { PROVIDER_CIRCUIT_FAILURES } from '../../src/core/provider-circuit.constants';
import { runQueuedAgent } from '../../src/services/run-queued-agent';
import { executeWithModelFallback } from '../../src/services/runtime-studio-fallback';

import type { RuntimeEvent } from '../../src/core/runtime/runtime-protocol.schemas';
import type {
  QueuedAgentInput,
  QueuedAgentParts,
  QueuedAgentView,
} from '../../src/services/run-queued-agent.types';
import type {
  ModelFallbackInfo,
  RuntimeStudioInput,
} from '../../src/services/runtime-studio.types';

const failed = (code: string): RuntimeEvent =>
  ({ type: 'run.failed', payload: { reason: { code, message: 'x' } } }) as unknown as RuntimeEvent;
const completed = { type: 'run.completed', payload: {} } as unknown as RuntimeEvent;

function setup(fallbackModels: readonly string[] = [], controller = new AbortController()) {
  const delivered: RuntimeEvent[] = [];
  const notices: ModelFallbackInfo[] = [];
  const waits: number[] = [];
  const seen: RuntimeStudioInput[] = [];
  const circuit = createProviderCircuit(() => 0);
  const input: RuntimeStudioInput = {
    prompt: 'do it',
    threadId: 'thread-1',
    requestId: 'request-1',
    provider: 'OLLAMA',
    model: 'a',
    signal: controller.signal,
    onEvent: (event) => delivered.push(event),
    onModelFallback: (info) => notices.push(info),
  };
  const dependencies = { input, configuration: () => ({ fallbackModels }) };
  const wait = (ms: number): Promise<void> => {
    waits.push(ms);
    return Promise.resolve();
  };
  /** Ends each attempt with the next event of the script, then keeps repeating the last. */
  const run = (script: readonly RuntimeEvent[], waiting = wait): Promise<void> =>
    executeWithModelFallback(
      dependencies,
      (current) => {
        const ending = script[Math.min(seen.length, script.length - 1)];
        seen.push(current.input);
        if (ending !== undefined) current.input.onEvent(ending);
        return Promise.resolve();
      },
      waiting,
      circuit,
    );
  return { delivered, notices, waits, seen, run, controller, circuit };
}

describe('a provider that is briefly unavailable', () => {
  it.each(['CLOUD_PROVIDER_UNAVAILABLE', 'CLOUD_PROVIDER_EMPTY_RESPONSE'])(
    'waits and tries the same model again after %s',
    async (code) => {
      const { run, seen, delivered, waits, notices } = setup();

      await run([failed(code), completed]);

      expect(waits).toEqual([15_000]);
      expect(seen.map((input) => input.requestId)).toEqual(['request-1', 'request-1.retry1']);
      expect(seen[1]?.prompt).toMatch(/temporarily unavailable.*Task:\ndo it$/su);
      expect(seen[1]?.model).toBe('a');
      expect(delivered).toEqual([completed]);
      expect(notices).toEqual([{ from: 'OLLAMA/a', to: 'OLLAMA/a', reason: 'provider-retry' }]);
    },
  );

  it('stops after two retries and shows the failure once', async () => {
    const { run, seen, delivered, waits } = setup();
    const down = failed('CLOUD_PROVIDER_UNAVAILABLE');

    await run([down]);

    expect(seen).toHaveLength(3);
    expect(waits).toEqual([15_000, 60_000]);
    expect(delivered).toEqual([down]);
  });

  it.each([
    'RUNTIME_RUN_FAILED',
    'RUNTIME_BUDGET_EXHAUSTED',
    'PAYG_CREDIT_EXHAUSTED',
    'MODEL_TOOL_REQUEST_UNREPAIRABLE',
    'PROVIDER_MODEL_UNAVAILABLE',
  ])('does not retry %s', async (code) => {
    const { run, seen, delivered, waits } = setup();

    await run([failed(code), completed]);

    expect(seen).toHaveLength(1);
    expect(waits).toEqual([]);
    expect(delivered).toHaveLength(1);
  });

  it('reads only the code: text that quotes a retry code starts nothing', async () => {
    const { run, seen, waits } = setup();
    const spoofed = {
      type: 'run.failed',
      payload: {
        reason: { code: 'RUNTIME_RUN_FAILED', message: 'CLOUD_PROVIDER_UNAVAILABLE' },
      },
    } as unknown as RuntimeEvent;

    await run([spoofed, completed]);

    expect(seen).toHaveLength(1);
    expect(waits).toEqual([]);
  });

  it('switches to a fallback model first, and retries only the last one', async () => {
    const { run, seen, waits, notices } = setup(['b']);

    await run([
      failed('CLOUD_PROVIDER_UNAVAILABLE'),
      failed('CLOUD_PROVIDER_UNAVAILABLE'),
      completed,
    ]);

    expect(seen.map((input) => input.model)).toEqual(['a', 'b', 'b']);
    expect(seen[2]?.requestId).toBe('request-1.fallback1.retry1');
    expect(seen[2]?.prompt).toMatch(
      /^Your previous attempt.*temporarily unavailable.*Task:\ndo it$/su,
    );
    expect(waits).toEqual([15_000]);
    expect(notices.map(({ reason }) => reason)).toEqual(['rate-limit', 'provider-retry']);
  });

  it('starts nothing more when the user stops during the wait', async () => {
    const controller = new AbortController();
    const { run, seen, delivered } = setup([], controller);

    await expect(
      run([failed('CLOUD_PROVIDER_UNAVAILABLE'), completed], () => {
        controller.abort();
        return Promise.resolve();
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });

    expect(seen).toHaveLength(1);
    expect(delivered).toEqual([]);
  });
});

describe('a provider that keeps failing', () => {
  const failTimes = (circuit: ReturnType<typeof setup>['circuit'], count: number): void => {
    for (let index = 0; index < count; index += 1) circuit.recordFailure('OLLAMA');
  };

  it('is not waited for once it is paused, and its failure is shown with the reason', async () => {
    const { run, seen, delivered, waits, notices, circuit } = setup();
    failTimes(circuit, PROVIDER_CIRCUIT_FAILURES - 1);
    const down = failed('CLOUD_PROVIDER_UNAVAILABLE');

    await run([down]);

    expect(seen).toHaveLength(1);
    expect(waits).toEqual([]);
    expect(delivered).toEqual([down]);
    expect(notices).toEqual([{ from: 'OLLAMA/a', to: 'OLLAMA/a', reason: 'provider-paused' }]);
  });

  it('is not tried at all while paused, and the error says so', async () => {
    const { run, seen, circuit } = setup();
    failTimes(circuit, PROVIDER_CIRCUIT_FAILURES);

    await expect(run([completed])).rejects.toThrow('is paused for now');
    expect(seen).toHaveLength(0);
  });

  it('hands the untouched request to a fallback on another provider', async () => {
    const { run, seen, notices, circuit } = setup(['b', 'GEMINI/c']);
    failTimes(circuit, PROVIDER_CIRCUIT_FAILURES);

    await run([completed]);

    expect(seen.map(({ provider, model, prompt }) => [provider, model, prompt])).toEqual([
      ['GEMINI', 'c', 'do it'],
    ]);
    expect(notices).toEqual([{ from: 'OLLAMA/a', to: 'GEMINI/c', reason: 'provider-paused' }]);
  });

  it('counts a failure once, and forgets the failures when a run completes', async () => {
    const { run, circuit } = setup();
    failTimes(circuit, PROVIDER_CIRCUIT_FAILURES - 2);

    await run([failed('CLOUD_PROVIDER_UNAVAILABLE'), completed]);
    failTimes(circuit, PROVIDER_CIRCUIT_FAILURES - 1);

    expect(circuit.pausedForMs('OLLAMA')).toBe(0);
  });
});

describe('what the panel is told about a switch', () => {
  async function detailsFor(info: ModelFallbackInfo): Promise<string> {
    const posted: unknown[] = [];
    const parts = {
      workflows: {
        runtimeThread: () => Promise.resolve('thread-1'),
        execute: () => Promise.resolve(),
        acquireAttachments: () => Promise.resolve(undefined),
      },
      studio: {
        execute: (input: RuntimeStudioInput) => {
          input.onModelFallback?.(info);
          return Promise.resolve();
        },
      },
      state: {
        snapshot: { runtime: { protocolSelection: { mode: 'runtime-v2', descriptor: {} } } },
      },
    } as unknown as QueuedAgentParts;
    const view = {
      view: () => ({
        postEvent: (event: unknown) => {
          posted.push(event);
          return Promise.resolve();
        },
        postError: () => Promise.resolve(),
        postResult: () => Promise.resolve(),
      }),
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    } as unknown as QueuedAgentView;
    const queued = {
      queuedInput: { content: 'go', attachments: [], selection: { routingMode: 'AUTO' } },
      requestId: 'request-1',
      signal: new AbortController().signal,
    } as unknown as QueuedAgentInput;

    await runQueuedAgent(parts, view, queued);

    return JSON.stringify(posted);
  }

  it('keeps the reason: spent credit is not reported as a busy model', async () => {
    const shown = await detailsFor({ from: 'A/a', to: 'B/b', reason: 'credit' });

    expect(shown).toContain('Credit used up on {0}, continuing on {1}');
    expect(shown).not.toContain('rate limited');
  });

  it('says that a provider was paused, with or without a model taking over', async () => {
    const alone = await detailsFor({ from: 'A/a', to: 'A/a', reason: 'provider-paused' });
    const switched = await detailsFor({ from: 'A/a', to: 'B/b', reason: 'provider-paused' });

    expect(alone).toContain('Provider paused');
    expect(alone).toContain('{0} keeps failing, so it will not be tried again for a few minutes');
    expect(switched).toContain('{0} keeps failing and is paused for now; continuing on {1}');
  });

  it('says it is trying again, not that it switched', async () => {
    const shown = await detailsFor({ from: 'A/a', to: 'A/a', reason: 'provider-retry' });

    expect(shown).toContain('Trying again');
    expect(shown).toContain('{0} is temporarily unavailable; trying again shortly');
    expect(shown).not.toContain('Switched model');
  });
});
