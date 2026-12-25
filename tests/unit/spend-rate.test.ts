import { afterEach, describe, expect, it, vi } from 'vitest';

import { startSpendGuard } from '../../src/headless/headless-spend';
import { createSpendGuard } from '../../src/headless/spend-guard';
import { tokenRateFrom } from '../../src/headless/spend-rate';

import type { GoalSpendReading } from '../../src/core/goal-spend.types';
import type { HeadlessInvocation } from '../../src/headless/headless-args.types';

const catalog = [
  {
    provider: 'DEEPSEEK',
    modelKey: 'deepseek-v4.1-flash',
    inputUsdPerMillion: '0.07',
    outputUsdPerMillion: '0.14',
  },
  { provider: 'ZAI', modelKey: 'glm-5.3', inputUsdPerMillion: 0.6, outputUsdPerMillion: 2.2 },
  { provider: 'X', modelKey: 'unpriced', inputUsdPerMillion: null, outputUsdPerMillion: null },
];

const reading = (used: number): GoalSpendReading => ({ tokens: { used, periodKey: '2026-12' } });

describe('the price of a token for --max-spend', () => {
  it('is the dearest listed price of the model, so the guard is never late', () => {
    expect(tokenRateFrom(catalog, [{ model: 'deepseek/deepseek-v4.1-flash' }])).toBe(0.14);
  });

  it('is the dearest of the model and its fallbacks', () => {
    expect(
      tokenRateFrom(catalog, [
        { model: 'deepseek/deepseek-v4.1-flash' },
        { provider: 'ZAI', model: 'glm-5.3' },
      ]),
    ).toBe(2.2);
  });

  it.each([
    ['no model was named', []],
    ['the model has no price', [{ model: 'X/unpriced' }]],
    ['one fallback is not listed', [{ model: 'ZAI/glm-5.3' }, { model: 'ZAI/other' }]],
  ])('is unknown when %s', (_label, models) => {
    expect(tokenRateFrom(catalog, models)).toBeUndefined();
  });
});

describe('--max-spend counts money, not tokens', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  /** The live fault: 4.88 million tokens that cost 0.67 USD tripped a 3.30 USD limit. */
  const spentAfter = async (
    used: number,
    microUsdPerToken: number | undefined,
  ): Promise<string | undefined> => {
    vi.useFakeTimers();
    let now = 0;
    const guard = createSpendGuard({
      limitMicroUsd: 3_300_000,
      intervalMs: 1_000,
      microUsdPerToken,
      read: () => Promise.resolve(reading(now)),
    });
    await guard.begin();
    const stop = guard.watch(() => undefined);
    now = used;
    await vi.advanceTimersByTimeAsync(1_100);
    stop();
    return guard.tripped();
  };

  it('keeps a run going while the tokens at the model price are under the limit', async () => {
    await expect(spentAfter(4_880_000, 0.14)).resolves.toBeUndefined();
  });

  it('stops when the tokens at the model price reach the limit', async () => {
    await expect(spentAfter(24_000_000, 0.14)).resolves.toContain('estimated $3.36');
  });

  it('keeps the stricter one-dollar-per-million count when the price is unknown, and says so', async () => {
    await expect(spentAfter(4_880_000, undefined)).resolves.toContain('price is unknown');
  });

  it('takes credit actually spent whatever the token price', async () => {
    vi.useFakeTimers();
    let purchased = 10_000_000;
    const guard = createSpendGuard({
      limitMicroUsd: 1_000_000,
      intervalMs: 1_000,
      microUsdPerToken: 0.14,
      read: () =>
        Promise.resolve({
          ...reading(0),
          wallet: { grantMicroUsd: 0, purchasedMicroUsd: purchased, periodKey: '2026-12' },
        }),
    });
    await guard.begin();
    const stop = guard.watch(() => undefined);
    purchased -= 1_500_000;
    await vi.advanceTimersByTimeAsync(1_100);
    stop();

    expect(guard.tripped()).toContain('$1.50');
  });

  it('asks for the price of the run models before the run starts', async () => {
    const readTokenRate = vi.fn(async () => 0.14);
    const guard = await startSpendGuard(
      { maxSpendMicroUsd: 1, model: 'deepseek/deepseek-v4.1-flash' } as HeadlessInvocation,
      { token: 'x' },
      { readSpend: () => Promise.resolve(reading(0)), readTokenRate },
    );

    expect(typeof guard).toBe('object');
    expect(readTokenRate).toHaveBeenCalledWith([{ model: 'deepseek/deepseek-v4.1-flash' }]);
  });
});
