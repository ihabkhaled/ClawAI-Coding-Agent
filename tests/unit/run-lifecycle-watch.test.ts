import { describe, expect, it, vi } from 'vitest';

import { RunLifecycleWatch } from '../../src/services/run-lifecycle-watch';

import type { RuntimeEvent } from '../../src/core/runtime/runtime-protocol.schemas';

function harness(signal: AbortSignal = new AbortController().signal) {
  const emit = vi.fn(async () => ({ blocked: false, reason: 'passed' }) as const);
  return { emit, watch: new RunLifecycleWatch({ emit }, signal) };
}

function event(type: string, payload: unknown = {}): RuntimeEvent {
  return { type, payload } as unknown as RuntimeEvent;
}

describe('RunLifecycleWatch', () => {
  it.each([
    ['run.cancelled', {}, 'user'],
    ['run.blocked', {}, 'blocked'],
    ['run.paused', {}, 'budget'],
    ['run.failed', { reason: { code: 'RUNTIME_BUDGET_EXHAUSTED', message: 'spent' } }, 'budget'],
    ['run.failed', { reason: { code: 'PROVIDER_ERROR', message: 'down' } }, 'error'],
  ])('announces %s as an interrupt', (type, payload, reason) => {
    const { emit, watch } = harness();

    watch.event(event(type, payload));
    watch.finished(false);

    expect(emit).toHaveBeenCalledWith({ event: 'interrupt', reason });
  });

  it('says nothing when the run completed', () => {
    const { emit, watch } = harness();

    watch.event(event('run.phase'));
    watch.event(event('run.completed'));
    watch.finished(false);

    expect(emit).not.toHaveBeenCalled();
  });

  it('reports a stop that never produced an ending as the user', () => {
    const { emit, watch } = harness(AbortSignal.abort());

    watch.finished(true);

    expect(emit).toHaveBeenCalledWith({ event: 'interrupt', reason: 'user' });
  });

  it('reports a request that threw as an error', () => {
    const { emit, watch } = harness();

    watch.finished(true);

    expect(emit).toHaveBeenCalledWith({ event: 'interrupt', reason: 'error' });
  });

  it('announces a fallback model, but not a retry of the same one', () => {
    const { emit, watch } = harness();

    watch.modelFallback({ from: 'A/a', to: 'A/a', reason: 'provider-retry' });
    watch.modelFallback({ from: 'A/a', to: 'B/b', reason: 'credit' });

    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith({
      event: 'model-switch',
      from: 'A/a',
      to: 'B/b',
      reason: 'credit',
    });
  });

  it('works for a host without hooks', () => {
    const watch = new RunLifecycleWatch(undefined, AbortSignal.abort());

    expect(() => {
      watch.modelFallback({ from: 'A/a', to: 'B/b' });
      watch.finished(true);
    }).not.toThrow();
  });
});
