import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KEEP_AWAKE_MAX_MS, KEEP_AWAKE_START_DELAY_MS } from '../../src/core/keep-awake.constants';
import { KeepAwakeService } from '../../src/services/keep-awake-service';

import type { KeepAwakeState } from '../../src/services/keep-awake-service.types';

function state(active: number, waiting?: 'approval' | 'question'): KeepAwakeState {
  return {
    approvalRequest: waiting === 'approval' ? { id: 'a' } : undefined,
    questionRequest: waiting === 'question' ? { id: 'q' } : undefined,
    generationQueue: {
      active: Array.from({ length: active }, () => ({})),
      capacity: 2,
      pending: [],
    },
  } as unknown as KeepAwakeState;
}

function harness() {
  const release = vi.fn();
  const log = vi.fn();
  const endings: (() => void)[] = [];
  const start = vi.fn((ended: () => void) => {
    endings.push(ended);
    return { release };
  });
  const options = { enabled: true };
  const service = new KeepAwakeService({ enabled: () => options.enabled, log, start });
  return { endings, log, options, release, service, start };
}

describe('KeepAwakeService', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('holds one helper during a run and lets go at its end', () => {
    const { release, service, start } = harness();
    service.update(state(1));
    vi.advanceTimersByTime(KEEP_AWAKE_START_DELAY_MS);
    service.update(state(1));
    vi.advanceTimersByTime(KEEP_AWAKE_START_DELAY_MS);
    expect(start).toHaveBeenCalledTimes(1);
    expect(release).not.toHaveBeenCalled();

    service.update(state(0));
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('starts nothing for a short run or while the setting is off', () => {
    const { options, service, start } = harness();
    service.update(state(1));
    vi.advanceTimersByTime(KEEP_AWAKE_START_DELAY_MS - 1);
    service.update(state(0));
    options.enabled = false;
    service.update(state(1));
    vi.advanceTimersByTime(KEEP_AWAKE_START_DELAY_MS * 2);

    expect(start).not.toHaveBeenCalled();
  });

  it.each(['approval', 'question'] as const)('lets go while the run waits: %s', (waiting) => {
    const { release, service, start } = harness();
    service.update(state(1));
    vi.advanceTimersByTime(KEEP_AWAKE_START_DELAY_MS);
    service.update(state(1, waiting));
    expect(release).toHaveBeenCalledTimes(1);

    service.update(state(1));
    vi.advanceTimersByTime(KEEP_AWAKE_START_DELAY_MS);
    expect(start).toHaveBeenCalledTimes(2);
  });

  it('stays awake when a second run goes on while the first one waits', () => {
    const { release, service } = harness();
    service.update(state(2));
    vi.advanceTimersByTime(KEEP_AWAKE_START_DELAY_MS);
    service.update(state(2, 'approval'));

    expect(release).not.toHaveBeenCalled();
  });

  it('lets go at the maximum time, and a pause does not buy more', () => {
    const { release, service, start } = harness();
    service.update(state(1));
    vi.advanceTimersByTime(KEEP_AWAKE_START_DELAY_MS + KEEP_AWAKE_MAX_MS / 2);
    service.update(state(1, 'approval'));
    service.update(state(1));
    vi.advanceTimersByTime(KEEP_AWAKE_MAX_MS / 2);
    expect(start).toHaveBeenCalledTimes(2);
    expect(release).toHaveBeenCalledTimes(2);

    service.update(state(1));
    vi.advanceTimersByTime(KEEP_AWAKE_START_DELAY_MS);
    expect(start).toHaveBeenCalledTimes(2);

    service.update(state(0));
    service.update(state(1));
    vi.advanceTimersByTime(KEEP_AWAKE_START_DELAY_MS);
    expect(start).toHaveBeenCalledTimes(3);
  });

  it('says once that the helper is missing, and tries again only after a change', () => {
    const { log, service, start } = harness();
    start.mockImplementation(() => {
      throw new Error('not found');
    });
    for (let run = 0; run < 3; run += 1) {
      service.update(state(1));
      vi.advanceTimersByTime(KEEP_AWAKE_START_DELAY_MS);
      service.update(state(0));
    }
    expect(start).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledTimes(1);

    service.retry();
    service.update(state(1));
    vi.advanceTimersByTime(KEEP_AWAKE_START_DELAY_MS);
    expect(start).toHaveBeenCalledTimes(2);
  });

  it('does not start a helper again and again when it keeps stopping', () => {
    const { endings, log, service, start } = harness();
    service.update(state(1));
    vi.advanceTimersByTime(KEEP_AWAKE_START_DELAY_MS);
    endings[0]?.();
    service.update(state(1));
    vi.advanceTimersByTime(KEEP_AWAKE_START_DELAY_MS);

    expect(start).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledTimes(1);
  });

  it('lets go when the window closes', () => {
    const { release, service } = harness();
    service.update(state(1));
    vi.advanceTimersByTime(KEEP_AWAKE_START_DELAY_MS);
    service.dispose();

    expect(release).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});
