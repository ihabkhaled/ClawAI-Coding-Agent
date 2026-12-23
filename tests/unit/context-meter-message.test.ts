import { describe, expect, it } from 'vitest';

import {
  contextMeterReading,
  contextWindowMessage,
  parseContextMeterRequest,
} from '../../src/core/context-meter-message';

import type { ContextMeterMeasureRequest } from '../../src/core/context-meter-message.types';
import type { ModelCatalogEntry } from '../../src/core/model-catalog';

function entry(contextTokens: number | null): ModelCatalogEntry {
  return {
    id: 'id',
    key: 'PROVIDER:model',
    provider: 'PROVIDER',
    model: 'model',
    displayName: 'Model',
    isLocal: false,
    source: 'connector',
    supportsStreaming: true,
    supportsTools: true,
    supportsVision: false,
    supportsStructuredOutput: false,
    contextTokens,
  };
}

const chosen = (contextTokens: number | null) => ({
  routingMode: 'MANUAL_MODEL' as const,
  selectedModel: 'PROVIDER:model',
  models: [entry(contextTokens)],
});
const automatic = { ...chosen(40_000), routingMode: 'AUTO' as const };

const measure: ContextMeterMeasureRequest = {
  type: 'measure',
  threadId: 't-1',
  usedTokens: 1_000,
  messageBytes: 400,
  answerBytes: 800,
};

describe('parseContextMeterRequest', () => {
  it('accepts a measurement, with or without a saved conversation, and a summarize request', () => {
    expect(parseContextMeterRequest(measure)).toEqual(measure);
    expect(parseContextMeterRequest({ ...measure, threadId: null })).toMatchObject({
      threadId: null,
    });
    expect(parseContextMeterRequest({ type: 'compact', threadId: 't-1' })).toEqual({
      type: 'compact',
      threadId: 't-1',
    });
  });

  it.each([
    ['nothing', undefined],
    ['a string', 'measure'],
    ['an unknown type', { type: 'erase', threadId: 't-1' }],
    ['a negative total', { ...measure, usedTokens: -1 }],
    ['a fractional total', { ...measure, usedTokens: 1.5 }],
    ['an endless total', { ...measure, usedTokens: Number.POSITIVE_INFINITY }],
    ['a window the panel made up', { ...measure, totalTokens: 9_000_000 }],
    ['a summarize request for no conversation', { type: 'compact', threadId: null }],
    ['an empty conversation id', { type: 'compact', threadId: '' }],
    ['an oversized conversation id', { type: 'compact', threadId: 'x'.repeat(201) }],
  ])('refuses %s', (_name, payload) => {
    expect(parseContextMeterRequest(payload)).toBeUndefined();
  });
});

describe('contextWindowMessage', () => {
  it('reports the selected model window', () => {
    expect(contextWindowMessage(chosen(40_000))).toEqual({
      type: 'window',
      totalTokens: 40_000,
      gap: null,
    });
  });

  it('says why there is no window instead of guessing one', () => {
    expect(contextWindowMessage(automatic)).toMatchObject({ totalTokens: null, gap: 'automatic' });
    expect(contextWindowMessage(chosen(null))).toMatchObject({
      totalTokens: null,
      gap: 'unreported',
    });
    expect(contextWindowMessage({ ...chosen(40_000), selectedModel: 'GONE:model' })).toMatchObject({
      totalTokens: null,
      gap: 'unreported',
    });
  });
});

describe('contextMeterReading', () => {
  it('keeps the total the panel shows and adds the window, the split and the reserve', () => {
    expect(contextMeterReading(measure, chosen(40_000))).toEqual({
      type: 'reading',
      threadId: 't-1',
      state: 'ok',
      usedTokens: 1_000,
      totalTokens: 40_000,
      percent: 3,
      offerCompaction: false,
      gap: null,
      reservedTokens: 10_000,
      breakdown: [
        { category: 'messages', tokens: 100 },
        { category: 'answers', tokens: 200 },
        { category: 'rest', tokens: 700 },
      ],
    });
  });

  it('offers to summarize at the compaction threshold and not a token sooner', () => {
    const at = (usedTokens: number) =>
      contextMeterReading({ ...measure, usedTokens }, chosen(40_000)).offerCompaction;
    expect(at(27_000)).toBe(true);
    expect(at(26_999)).toBe(false);
  });

  it('never offers or measures against an unknown window', () => {
    expect(contextMeterReading({ ...measure, usedTokens: 9_000_000 }, automatic)).toMatchObject({
      state: 'unknown',
      totalTokens: null,
      percent: null,
      reservedTokens: null,
      offerCompaction: false,
      gap: 'automatic',
    });
  });
});
