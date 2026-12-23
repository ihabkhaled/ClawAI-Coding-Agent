import { describe, expect, it } from 'vitest';

import { isRouterSelectedMode } from '../../src/core/configuration';
import { contextBreakdown, contextMeter } from '../../src/core/context-meter';
import { selectedModelCapacity } from '../../src/core/model-catalog';

import type { ModelCatalogEntry } from '../../src/core/model-catalog';

function entry(contextTokens: number | null): ModelCatalogEntry {
  return {
    id: 'id',
    key: 'PROVIDER:claude-sonnet-5',
    provider: 'PROVIDER',
    model: 'claude-sonnet-5',
    displayName: 'Sonnet',
    isLocal: false,
    source: 'connector',
    supportsStreaming: true,
    supportsTools: true,
    supportsVision: false,
    supportsStructuredOutput: false,
    contextTokens,
  };
}

describe('contextMeter', () => {
  it('reports ok, tight and over against a known window, using the same reserve as the budget', () => {
    expect(contextMeter(1_000, 40_000)).toEqual({
      state: 'ok',
      usedTokens: 1_000,
      totalTokens: 40_000,
      percent: 3,
      offerCompaction: false,
      breakdown: [],
    });

    expect(contextMeter(29_000, 40_000)).toMatchObject({ state: 'tight', percent: 73 });
    expect(contextMeter(31_000, 40_000)).toMatchObject({ state: 'over', percent: 78 });
  });

  it('never reports a fraction of an unknown window', () => {
    const result = contextMeter(999, null);
    expect(result.state).toBe('unknown');
    expect(result.totalTokens).toBeNull();
    expect(result.percent).toBeNull();
    expect(result.offerCompaction).toBe(false);
  });

  it('reads unknown for a routing mode the router has not chosen a model for', () => {
    expect(isRouterSelectedMode('AUTO')).toBe(true);
    const capacity = selectedModelCapacity('AUTO', 'PROVIDER:claude-sonnet-5', [entry(200_000)]);
    expect(capacity).toBeNull();
    expect(contextMeter(500, capacity).state).toBe('unknown');
  });

  it('offers compaction at exactly the compaction trigger threshold, never a token sooner', () => {
    // capacity 40_000 -> reserved 10_000 -> availableForPrompt 30_000; 0.9 of that is 27_000.
    expect(contextMeter(27_000, 40_000).offerCompaction).toBe(true);
    expect(contextMeter(26_999, 40_000).offerCompaction).toBe(false);
  });

  it('carries the caller-supplied breakdown through unchanged', () => {
    const breakdown = [
      { category: 'messages' as const, tokens: 800 },
      { category: 'rest' as const, tokens: 200 },
    ];
    expect(contextMeter(1_000, 40_000, breakdown).breakdown).toEqual(breakdown);
  });

  it('never reports a negative or fractional percent', () => {
    const result = contextMeter(0, 40_000);
    expect(result.percent).toBe(0);
    expect(Number.isInteger(result.percent)).toBe(true);
  });
});

describe('contextBreakdown', () => {
  it('splits the total into messages, answers and the rest, and the parts add up', () => {
    const parts = contextBreakdown(1_000, { messageBytes: 400, answerBytes: 1_201 });
    expect(parts).toEqual([
      { category: 'messages', tokens: 100 },
      { category: 'answers', tokens: 301 },
      { category: 'rest', tokens: 599 },
    ]);
    expect(parts.reduce((total, part) => total + part.tokens, 0)).toBe(1_000);
  });

  it('leaves out a part that uses nothing', () => {
    expect(contextBreakdown(100, { messageBytes: 400, answerBytes: 0 })).toEqual([
      { category: 'messages', tokens: 100 },
    ]);
  });

  it('gives no split when the text alone is larger than the total', () => {
    expect(contextBreakdown(100, { messageBytes: 4_000, answerBytes: 4_000 })).toEqual([]);
  });
});
