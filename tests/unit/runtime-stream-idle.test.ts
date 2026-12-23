import { describe, expect, it } from 'vitest';

import {
  createRuntimeStreamIdleTracker,
  isProgressOnlyEvent,
  reattachWhenIdle,
  RuntimeStreamIdleError,
} from '../../src/core/runtime/runtime-stream-idle';
import {
  RUNTIME_STREAM_IDLE_MESSAGE,
  RUNTIME_STREAM_IDLE_MS,
  RUNTIME_STREAM_PROGRESS_CEILING_MS,
} from '../../src/core/runtime/runtime-stream-idle.constants';

import type { RuntimeDispatchState } from '../../src/core/runtime/runtime-event-stream.types';

const IDLE = 1_000;

function tracker() {
  const clock = { now: 0 };
  return { clock, idle: createRuntimeStreamIdleTracker(() => clock.now, IDLE) };
}

describe('runtime stream idle tracker', () => {
  it('defaults to a ten minute budget', () => {
    expect(RUNTIME_STREAM_IDLE_MS).toBe(600_000);
  });

  it('stays ok inside the window', () => {
    const { clock, idle } = tracker();
    clock.now = IDLE - 1;
    expect(idle.evaluate(0)).toBe('ok');
  });

  it('asks to reattach once, then fails after another full window', () => {
    const { clock, idle } = tracker();
    clock.now = IDLE;
    expect(idle.evaluate(0)).toBe('reattach');
    clock.now = IDLE + IDLE - 1;
    expect(idle.evaluate(0)).toBe('ok');
    clock.now = IDLE * 2;
    expect(idle.evaluate(0)).toBe('fail');
  });

  it('is reset by a real event, including the reattach strike', () => {
    const { clock, idle } = tracker();
    clock.now = IDLE;
    expect(idle.evaluate(0)).toBe('reattach');
    clock.now = IDLE + 10;
    idle.recordEvent('model.delta');
    clock.now = IDLE * 2 + 9;
    expect(idle.evaluate(0)).toBe('ok');
    clock.now = IDLE * 2 + 10 + IDLE;
    expect(idle.evaluate(0)).toBe('reattach');
  });

  it('is not reset by evaluating alone, so heartbeats cannot hide a hang', () => {
    const { clock, idle } = tracker();
    for (let at = 100; at < IDLE; at += 100) {
      clock.now = at;
      expect(idle.evaluate(0)).toBe('ok');
    }
    clock.now = IDLE;
    expect(idle.evaluate(0)).toBe('reattach');
  });

  it('pauses while a tool call is outstanding and restarts the window after', () => {
    const { clock, idle } = tracker();
    clock.now = IDLE * 50;
    expect(idle.evaluate(1)).toBe('ok');
    clock.now = IDLE * 50 + IDLE - 1;
    expect(idle.evaluate(0)).toBe('ok');
    clock.now = IDLE * 51;
    expect(idle.evaluate(0)).toBe('reattach');
  });

  it('reattachWhenIdle reports true on reattach and throws the typed error on failure', () => {
    const { clock, idle } = tracker();
    const state = { pendingDispatches: new Set<Promise<void>>() } as RuntimeDispatchState;
    expect(reattachWhenIdle(idle, state)).toBe(false);
    clock.now = IDLE;
    expect(reattachWhenIdle(idle, state)).toBe(true);
    clock.now = IDLE * 2;
    let caught: unknown;
    try {
      reattachWhenIdle(idle, state);
    } catch (error: unknown) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(RuntimeStreamIdleError);
    expect((caught as RuntimeStreamIdleError).message).toBe(RUNTIME_STREAM_IDLE_MESSAGE);
    expect((caught as RuntimeStreamIdleError).idleMs).toBe(IDLE);
  });

  it('reattachWhenIdle holds the window open while a dispatch is pending', () => {
    const { clock, idle } = tracker();
    const state = {
      pendingDispatches: new Set<Promise<void>>([new Promise<void>(() => undefined)]),
    } as RuntimeDispatchState;
    clock.now = IDLE * 10;
    expect(reattachWhenIdle(idle, state)).toBe(false);
  });
});

describe('progress-only events', () => {
  const CEILING = 3 * IDLE;

  function limited() {
    const clock = { now: 0 };
    return { clock, idle: createRuntimeStreamIdleTracker(() => clock.now, IDLE, CEILING) };
  }

  it('may renew the window for thirty minutes by default', () => {
    expect(RUNTIME_STREAM_PROGRESS_CEILING_MS).toBe(1_800_000);
  });

  it.each([
    'reasoning.delta',
    'status.changed',
    'narration.delta',
    'run.phase',
    'run.phase.changed',
  ])('%s only reports progress', (type) => {
    expect(isProgressOnlyEvent(type)).toBe(true);
  });

  it.each([
    'model.delta',
    'model.turn.started',
    'tool.completed',
    'run.created',
    'run.phases',
    'status',
  ])('%s is substantive', (type) => {
    expect(isProgressOnlyEvent(type)).toBe(false);
  });

  it('keep a long think alive below the ceiling', () => {
    const { clock, idle } = limited();
    for (let at = IDLE - 1; at < CEILING; at += IDLE - 1) {
      clock.now = at;
      idle.recordEvent('reasoning.delta');
      expect(idle.evaluate(0)).toBe('ok');
    }
  });

  it('stop holding the run open at the ceiling: one reattach, then failure', () => {
    const { clock, idle } = limited();
    const verdicts: string[] = [];
    for (let at = 500; at <= CEILING + 2 * IDLE; at += 500) {
      clock.now = at;
      idle.recordEvent('status.changed');
      const verdict = idle.evaluate(0);
      if (verdict !== 'ok') verdicts.push(`${verdict}@${String(at)}`);
    }
    // The last renewal is at 2500, just under the ceiling.
    expect(verdicts).toEqual(['reattach@3500', 'fail@4500']);
  });

  it('get a fresh ceiling from a substantive event', () => {
    const { clock, idle } = limited();
    clock.now = CEILING - 1;
    idle.recordEvent('model.delta');
    clock.now = CEILING + IDLE - 2;
    idle.recordEvent('reasoning.delta');
    clock.now = CEILING + 2 * IDLE - 3;
    expect(idle.evaluate(0)).toBe('ok');
  });

  it('get a fresh ceiling after a long tool call', () => {
    const { clock, idle } = limited();
    clock.now = CEILING * 5;
    expect(idle.evaluate(1)).toBe('ok');
    clock.now += IDLE - 1;
    idle.recordEvent('reasoning.delta');
    clock.now += IDLE - 1;
    expect(idle.evaluate(0)).toBe('ok');
  });
});
