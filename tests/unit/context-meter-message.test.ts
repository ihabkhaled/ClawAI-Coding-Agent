import { describe, expect, it, vi } from 'vitest';

import { postContextMeterTo, toContextMeterMessage } from '../../src/webview/context-meter-message';

import type {
  ContextMeterMessage,
  ContextMeterPanel,
} from '../../src/webview/context-meter-message.types';

/** A deliberately malformed update, for cases `ContextMeterMessage`'s own types would reject at compile time. */
function invalid(update: Record<string, unknown>): Omit<ContextMeterMessage, 'type'> {
  return update as unknown as Omit<ContextMeterMessage, 'type'>;
}

function panelFor(threadId: string | undefined, postMessage = vi.fn(async () => true)) {
  return { descriptor: { threadId }, target: { webview: { postMessage } } };
}

describe('toContextMeterMessage', () => {
  it('builds the host to panel message for a known window', () => {
    expect(
      toContextMeterMessage({
        threadId: 't-1',
        state: 'ok',
        usedTokens: 1_000,
        totalTokens: 40_000,
        percent: 3,
        offerCompaction: false,
        breakdown: [{ category: 'history', tokens: 1_000 }],
      }),
    ).toEqual({
      type: 'contextMeter',
      threadId: 't-1',
      state: 'ok',
      usedTokens: 1_000,
      totalTokens: 40_000,
      percent: 3,
      offerCompaction: false,
      breakdown: [{ category: 'history', tokens: 1_000 }],
    });
  });

  it('builds the message for an unknown window with null total and percent', () => {
    expect(
      toContextMeterMessage({
        threadId: 't-1',
        state: 'unknown',
        usedTokens: 500,
        totalTokens: null,
        percent: null,
        offerCompaction: false,
        breakdown: [],
      }),
    ).toMatchObject({ state: 'unknown', totalTokens: null, percent: null });
  });

  it.each([
    [
      'an empty thread',
      {
        threadId: '',
        state: 'ok',
        usedTokens: 1,
        totalTokens: 10,
        percent: 10,
        offerCompaction: false,
        breakdown: [],
      },
    ],
    [
      'an unknown category',
      {
        threadId: 't-1',
        state: 'ok',
        usedTokens: 1,
        totalTokens: 10,
        percent: 10,
        offerCompaction: false,
        breakdown: [{ category: 'invented', tokens: 1 }],
      },
    ],
    [
      'a percent above 100',
      {
        threadId: 't-1',
        state: 'ok',
        usedTokens: 1,
        totalTokens: 10,
        percent: 101,
        offerCompaction: false,
        breakdown: [],
      },
    ],
    [
      'a negative token count',
      {
        threadId: 't-1',
        state: 'ok',
        usedTokens: -1,
        totalTokens: 10,
        percent: 10,
        offerCompaction: false,
        breakdown: [],
      },
    ],
    [
      'a state outside the fixed set',
      {
        threadId: 't-1',
        state: 'full',
        usedTokens: 1,
        totalTokens: 10,
        percent: 10,
        offerCompaction: false,
        breakdown: [],
      },
    ],
  ])('refuses %s', (_name, update) => {
    expect(toContextMeterMessage(invalid(update))).toBeNull();
  });
});

describe('postContextMeterTo', () => {
  const update = {
    threadId: 't-1',
    state: 'ok' as const,
    usedTokens: 1_000,
    totalTokens: 40_000,
    percent: 3,
    offerCompaction: false,
    breakdown: [],
  };

  it('posts only to the panels holding this conversation', async () => {
    const matching = vi.fn(async () => true);
    const other = vi.fn(async () => true);
    const panels: ContextMeterPanel[] = [panelFor('t-1', matching), panelFor('t-2', other)];

    expect(await postContextMeterTo(panels, update)).toBe(true);
    expect(matching).toHaveBeenCalledTimes(1);
    expect(other).not.toHaveBeenCalled();
  });

  it('reports false when no open panel holds this conversation', async () => {
    const panels: ContextMeterPanel[] = [panelFor('t-2')];
    expect(await postContextMeterTo(panels, update)).toBe(false);
  });

  it('reports false for a malformed update without posting anything', async () => {
    const post = vi.fn(async () => true);
    const panels: ContextMeterPanel[] = [panelFor('t-1', post)];

    expect(await postContextMeterTo(panels, { ...update, percent: 200 })).toBe(false);
    expect(post).not.toHaveBeenCalled();
  });
});
