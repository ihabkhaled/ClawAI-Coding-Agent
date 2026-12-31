import { describe, expect, it, vi } from 'vitest';

import { createProviderCircuit, ProviderPausedError } from '../../src/core/provider-circuit';
import { PROVIDER_CIRCUIT_FAILURES } from '../../src/core/provider-circuit.constants';
import { runWithFallbacks } from '../../src/sdk/agent-run-fallback';
import { createAgent } from '../../src/sdk/create-agent';
import { ANSWERED, COMPLETED, scriptedRuns } from '../helpers/scripted-runs';

import type { HeadlessStreamEvent } from '../../src/headless/headless-session.types';
import type { AttemptInput, AttemptOutcome } from '../../src/sdk/agent-run-fallback';
import type { FallbackConfig } from '../../src/sdk/agent-run-fallback.types';
import type { AgentEvent } from '../../src/sdk/create-agent.types';

const failed = (code: string, message = 'x'): HeadlessStreamEvent => ({
  type: 'run.failed',
  payload: { reason: { code, message } },
});
const DOWN = failed('CLOUD_PROVIDER_UNAVAILABLE');

const cutOff = (held = DOWN): AttemptOutcome => ({
  report: { outcome: 'failed', toolCalls: 1, terminalEvent: 'run.failed' },
  runId: 'run',
  threadId: 'thread',
  swallowed: true,
  held,
});
const finished: AttemptOutcome = {
  report: { outcome: 'completed', toolCalls: 2, terminalEvent: 'run.completed' },
  runId: 'run-2',
  threadId: 'thread',
  swallowed: false,
};

/** Plays `script`, repeating its last entry, on a clock that only the waits move. */
function setup(script: readonly AttemptOutcome[], extra: Partial<FallbackConfig> = {}) {
  let time = 0;
  const seen: AttemptInput[] = [];
  const waits: number[] = [];
  const circuit = createProviderCircuit(() => time);
  const told = {
    onProviderRetry: vi.fn(),
    onProviderPaused: vi.fn(),
    onModelFallback: vi.fn(),
    onHeldEnding: vi.fn(),
  };
  const attempt = (input: AttemptInput): Promise<AttemptOutcome> => {
    seen.push(input);
    input.progress.used = input.target;
    input.progress.rest = [...input.candidates];
    const outcome = script[Math.min(seen.length, script.length) - 1];
    return outcome === undefined
      ? Promise.reject(new Error('unscripted attempt'))
      : Promise.resolve(outcome);
  };
  const config: FallbackConfig = {
    primary: { provider: 'OLLAMA', model: 'a' },
    fallbacks: undefined,
    prompt: 'do it',
    deadlineMs: 300_000,
    now: () => time,
    circuit,
    ...told,
    sleep: (ms) => {
      waits.push(ms);
      time += ms;
      return Promise.resolve();
    },
    ...extra,
  };
  const pause = (provider: string, count = PROVIDER_CIRCUIT_FAILURES): void => {
    for (let index = 0; index < count; index += 1) circuit.recordFailure(provider);
  };
  return { run: () => runWithFallbacks(config, attempt), seen, waits, pause, ...told };
}

describe('a provider that is briefly down, with no fallback left', () => {
  it.each(['CLOUD_PROVIDER_UNAVAILABLE', 'CLOUD_PROVIDER_EMPTY_RESPONSE'])(
    'waits and runs the same model again after %s',
    async (code) => {
      const h = setup([cutOff(failed(code)), finished]);

      await expect(h.run()).resolves.toMatchObject({ outcome: 'completed', toolCalls: 3 });

      expect(h.waits).toEqual([15_000]);
      expect(h.seen[1]?.target).toEqual({ provider: 'OLLAMA', model: 'a' });
      expect(h.seen[1]?.prompt).toMatch(/temporarily unavailable.*Task:\ndo it$/su);
      expect(h.onProviderRetry).toHaveBeenCalledWith({ attempt: 1, waitMs: 15_000, code });
      expect(h.onHeldEnding).not.toHaveBeenCalled();
    },
  );

  it('retries twice, then reports the failure once', async () => {
    const h = setup([cutOff()]);

    await expect(h.run()).resolves.toMatchObject({
      outcome: 'failed',
      terminalEvent: 'run.failed',
      toolCalls: 3,
    });

    expect(h.waits).toEqual([15_000, 60_000]);
    expect(h.onHeldEnding).toHaveBeenCalledTimes(1);
    expect(h.onHeldEnding).toHaveBeenCalledWith(DOWN);
  });

  it('does not start a wait the deadline has no room for', async () => {
    const h = setup([cutOff()], { deadlineMs: 20_000 });

    await expect(h.run()).resolves.toMatchObject({ outcome: 'failed' });

    expect(h.waits).toEqual([15_000]);
    expect(h.onHeldEnding).toHaveBeenCalledTimes(1);
  });

  it('ends as cancelled when the caller stops during the wait', async () => {
    const controller = new AbortController();
    const h = setup([cutOff(), finished], {
      signal: controller.signal,
      sleep: () => {
        controller.abort();
        return Promise.resolve();
      },
    });

    await expect(h.run()).resolves.toEqual({
      outcome: 'cancelled',
      toolCalls: 1,
      runId: 'run',
      threadId: 'thread',
    });
    expect(h.seen).toHaveLength(1);
    expect(h.onHeldEnding).not.toHaveBeenCalled();
  });

  it('switches to a fallback at once, and waits only on the last model', async () => {
    const h = setup([cutOff(), cutOff(), finished], { fallbacks: [{ model: 'b' }] });

    await h.run();

    expect(h.seen.map(({ target }) => target.model)).toEqual(['a', 'b', 'b']);
    expect(h.waits).toEqual([15_000]);
  });
});

describe('a provider that keeps failing', () => {
  it('stops retrying once the provider is paused, and says so', async () => {
    const h = setup([cutOff()]);
    h.pause('OLLAMA', PROVIDER_CIRCUIT_FAILURES - 1);

    await expect(h.run()).resolves.toMatchObject({ outcome: 'failed' });

    expect(h.seen).toHaveLength(1);
    expect(h.waits).toEqual([]);
    expect(h.onProviderPaused).toHaveBeenCalledWith({ provider: 'OLLAMA', waitMs: 180_000 });
    expect(h.onHeldEnding).toHaveBeenCalledWith(DOWN);
  });

  it('starts nothing while the only provider is paused', async () => {
    const h = setup([finished]);
    h.pause('OLLAMA');

    await expect(h.run()).rejects.toBeInstanceOf(ProviderPausedError);
    expect(h.seen).toHaveLength(0);
  });

  it('starts on the first fallback of another provider, with the task unchanged', async () => {
    const h = setup([finished], {
      fallbacks: [{ model: 'b' }, { provider: 'GEMINI', model: 'c' }],
    });
    h.pause('OLLAMA');

    await h.run();

    expect(h.seen.map(({ target }) => target.model)).toEqual(['c']);
    expect(h.seen[0]?.prompt).toBe('do it');
    expect(h.onProviderPaused).toHaveBeenCalledTimes(1);
    expect(h.onModelFallback).toHaveBeenCalledWith({ from: 'OLLAMA/a', to: 'GEMINI/c' });
  });

  it('skips a paused provider when a model has to be replaced mid-run', async () => {
    const h = setup([cutOff(failed('PROVIDER_CREDIT_EXHAUSTED')), finished], {
      fallbacks: [
        { provider: 'GEMINI', model: 'b' },
        { provider: 'OPENAI', model: 'c' },
      ],
    });
    h.pause('GEMINI');

    await h.run();

    expect(h.seen.map(({ target }) => target.model)).toEqual(['a', 'c']);
  });
});

describe('the retry through createAgent', () => {
  // Each test names its own provider: the process shares one circuit breaker.
  async function run(provider: string, scripts: Parameters<typeof scriptedRuns>[0]) {
    const runtime = scriptedRuns(scripts);
    const events: AgentEvent[] = [];
    const sleep = vi.fn(() => Promise.resolve());
    const agent = createAgent({
      auth: { token: 't' },
      workspaceRoot: process.cwd(),
      transport: runtime.transport,
      provider,
      model: 'm',
      retry: { sleep },
    });
    const result = await agent.run('build it', { onEvent: (event) => events.push(event) });
    return { runtime, events, result, sleep };
  }

  it('recovers with a new run on the same thread and its own request ids', async () => {
    const { runtime, events, result } = await run('RETRY_ONE', [[DOWN], [ANSWERED, COMPLETED]]);

    expect(result).toMatchObject({ outcome: 'completed', exitCode: 0 });
    expect(result.error).toBeUndefined();
    const [first, second] = runtime.starts;
    expect(second?.threadId).toBe(first?.threadId);
    expect(second?.clientRequestId).not.toBe(first?.clientRequestId);
    expect(second?.idempotencyKey).not.toBe(first?.idempotencyKey);
    expect(events).toContainEqual({
      type: 'run.retrying',
      attempt: 1,
      waitMs: 15_000,
      code: 'CLOUD_PROVIDER_UNAVAILABLE',
    });
  });

  it('keeps the reason when every retry failed', async () => {
    const { runtime, result } = await run('RETRY_TWO', [[DOWN], [DOWN], [DOWN]]);

    expect(runtime.starts).toHaveLength(3);
    expect(result).toMatchObject({ outcome: 'failed', exitCode: 1 });
    expect(result.error).toContain('CLOUD_PROVIDER_UNAVAILABLE');
  });

  it('does not retry another code, even when its text quotes a transient one', async () => {
    const { runtime, sleep } = await run('RETRY_THREE', [
      [failed('RUNTIME_RUN_FAILED', 'CLOUD_PROVIDER_UNAVAILABLE')],
    ]);

    expect(runtime.starts).toHaveLength(1);
    expect(sleep).not.toHaveBeenCalled();
  });
});
