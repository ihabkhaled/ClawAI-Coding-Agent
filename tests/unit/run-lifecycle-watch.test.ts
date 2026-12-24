import { describe, expect, it, vi } from 'vitest';

import { RunLifecycleWatch } from '../../src/services/run-lifecycle-watch';

import type { AnnouncedHookPayload } from '../../src/core/lifecycle-hook-events.types';
import type { RuntimeEvent } from '../../src/core/runtime/runtime-protocol.schemas';

function harness(signal: AbortSignal = new AbortController().signal) {
  const emit = vi.fn(
    async (_payload: AnnouncedHookPayload) => ({ blocked: false, reason: 'passed' }) as const,
  );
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

describe('RunLifecycleWatch run-start and run-end', () => {
  it('tells run-start once, however often it is asked', () => {
    const { emit, watch } = harness();

    watch.started();
    watch.started();

    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith({ event: 'run-start' });
  });

  it('tells run-end alone for a completed run', () => {
    const { emit, watch } = harness();
    watch.started();

    watch.event(event('run.completed'));
    watch.finished(false);

    expect(emit.mock.calls.map(([payload]) => payload.event)).toEqual(['run-start', 'run-end']);
  });

  it.each([
    ['run.failed', { reason: { code: 'PROVIDER_ERROR', message: 'x' } }],
    ['run.cancelled', {}],
    ['run.blocked', {}],
    ['run.paused', {}],
  ])('tells run-end exactly once after %s, behind its interrupt', (type, payload) => {
    const { emit, watch } = harness();
    watch.started();

    watch.event(event(type, payload));
    watch.finished(false);
    watch.finished(false);
    watch.finished(true);

    const told = emit.mock.calls.map(([sent]) => sent.event);
    expect(told).toEqual(['run-start', 'interrupt', 'run-end']);
  });

  it('tells run-end once for a thrown error and for an aborted signal', () => {
    for (const signal of [new AbortController().signal, AbortSignal.abort()]) {
      const { emit, watch } = harness(signal);
      watch.started();

      watch.finished(true);
      watch.finished(true);

      expect(emit.mock.calls.filter(([sent]) => sent.event === 'run-end')).toHaveLength(1);
    }
  });

  it('never tells run-end for a run that was not started', () => {
    const { emit, watch } = harness();

    watch.finished(false);
    watch.finished(true);

    expect(emit.mock.calls.filter(([sent]) => sent.event === 'run-end')).toHaveLength(0);
  });

  it('returns at once and never throws, whatever the hook port does', () => {
    const ports = [
      { emit: () => new Promise<never>(() => undefined) },
      { emit: () => Promise.reject(new Error('rejected')) },
      {
        emit: () => {
          throw new Error('thrown');
        },
      },
    ];
    for (const port of ports) {
      const watch = new RunLifecycleWatch(port, new AbortController().signal);

      expect(() => {
        watch.started();
        watch.finished(true);
        watch.finished(true);
      }).not.toThrow();
    }
  });

  it('does nothing for a host without hooks', () => {
    const watch = new RunLifecycleWatch(undefined, new AbortController().signal);

    expect(() => {
      watch.started();
      watch.finished(false);
    }).not.toThrow();
  });
});
