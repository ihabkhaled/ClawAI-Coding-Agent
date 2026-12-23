import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { guardedSignal, readAsSpent } from '../../src/headless/headless-script-run';
import { createSpendGuard } from '../../src/headless/spend-guard';
import { terminalText } from '../../src/headless/terminal-text';

import type { HeadlessResult } from '../../src/headless/headless-result.types';
import type { SpendGuard } from '../../src/headless/spend-guard.types';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const ESC = String.fromCharCode(27);

function guardWith(read: () => Promise<{ tokens: { used: number; periodKey: string } }>) {
  return createSpendGuard({ limitMicroUsd: 2_500_000, intervalMs: 1_000, read });
}

describe('createSpendGuard', () => {
  it('trips once, after the account has spent the limit since the start', async () => {
    let used = 10_000;
    const guard = guardWith(() => Promise.resolve({ tokens: { used, periodKey: '2026-12' } }));
    await guard.begin();
    const tripped = vi.fn();
    const stop = guard.watch(tripped);
    await vi.advanceTimersByTimeAsync(1_100);
    expect(tripped).not.toHaveBeenCalled();
    used += 3_000_000;
    await vi.advanceTimersByTimeAsync(3_000);
    expect(tripped).toHaveBeenCalledTimes(1);
    expect(guard.tripped()).toContain('Stopped: the account spent');
    stop();
  });

  it('counts only what was spent after the first reading', async () => {
    const guard = guardWith(() => Promise.resolve({ tokens: { used: 9_000_000, periodKey: 'p' } }));
    await guard.begin();
    expect(guard.tripped()).toBeUndefined();
  });

  it('stops the work when the figures cannot be read, because unknown is not zero', async () => {
    let fail = false;
    const guard = guardWith(() =>
      fail
        ? Promise.reject(new Error('down'))
        : Promise.resolve({ tokens: { used: 0, periodKey: 'p' } }),
    );
    await guard.begin();
    fail = true;
    const tripped = vi.fn();
    guard.watch(tripped);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(tripped).toHaveBeenCalledTimes(1);
    expect(guard.tripped()).toContain('could not be read');
  });

  it('refuses to begin when the first reading fails', async () => {
    const guard = guardWith(() => Promise.reject(new Error('down')));
    await expect(guard.begin()).rejects.toThrow('down');
  });
});

const cancelled: HeadlessResult = {
  outcome: 'cancelled',
  exitCode: 130,
  toolCalls: 1,
  deniedCalls: 0,
  text: '',
};

const trippedGuard = (reason: string | undefined): SpendGuard => ({
  begin: () => Promise.resolve(),
  watch: () => () => undefined,
  tripped: () => reason,
});

describe('readAsSpent', () => {
  it('reports a run the guard ended as exhausted (exit 5), with the reason', () => {
    const result = readAsSpent(cancelled, trippedGuard('Stopped: the account spent $2.50.'), false);
    expect(result.outcome).toBe('exhausted');
    expect(result.exitCode).toBe(5);
    expect(result.error).toContain('Stopped');
  });

  it('keeps a real Ctrl+C a cancel, and leaves a completed run alone', () => {
    expect(readAsSpent(cancelled, trippedGuard('x'), true).exitCode).toBe(130);
    const done: HeadlessResult = { ...cancelled, outcome: 'completed', exitCode: 0 };
    expect(readAsSpent(done, trippedGuard('x'), false).exitCode).toBe(0);
    expect(readAsSpent(cancelled, trippedGuard(undefined), false).exitCode).toBe(130);
    expect(readAsSpent(cancelled, undefined, false).exitCode).toBe(130);
  });
});

describe('guardedSignal', () => {
  it('aborts when the guard trips, and follows the caller', () => {
    let trip: () => void = () => undefined;
    const guard: SpendGuard = {
      begin: () => Promise.resolve(),
      watch: (onTrip) => {
        trip = onTrip;
        return () => undefined;
      },
      tripped: () => undefined,
    };
    const caller = new AbortController();
    const { signal, stop } = guardedSignal(caller.signal, guard);
    expect(signal?.aborted).toBe(false);
    trip();
    expect(signal?.aborted).toBe(true);
    stop();
    const second = guardedSignal(caller.signal, guard);
    caller.abort();
    expect(second.signal?.aborted).toBe(true);
  });

  it('is the caller signal when there is no guard', () => {
    const caller = new AbortController();
    expect(guardedSignal(caller.signal, undefined).signal).toBe(caller.signal);
  });
});

describe('terminalText', () => {
  it('removes escape sequences, C1 controls, direction overrides and lone carriage returns', () => {
    const text = `a${ESC}[2Jb${String.fromCharCode(0x9b)}2Jc\u202ed\re${ESC}]0;t\u0007f`;
    const clean = terminalText(text);
    expect(clean).not.toContain(ESC);
    expect(clean).not.toContain('\u202e');
    expect(clean).not.toContain('\r');
    expect(clean.startsWith('ab')).toBe(true);
    expect(clean.endsWith('f')).toBe(true);
  });

  it('keeps ordinary text, tabs and newlines', () => {
    expect(terminalText('one\ttwo\nthree')).toBe('one\ttwo\nthree');
  });
});
