import { describe, expect, it } from 'vitest';

import { renderContextMeterMarkup } from '../../src/webview/context-meter-markup';

import type { ContextMeterResult } from '../../src/core/context-meter.types';

const identity = (message: string): string => message;

/** Marks every string that passed through the translator, so a test can tell
 * a translated label apart from a plain number formatted with `String`. */
const marked = (message: string): string => `[[${message}]]`;

function result(overrides: Partial<ContextMeterResult> = {}): ContextMeterResult {
  return {
    state: 'ok',
    usedTokens: 1_000,
    totalTokens: 40_000,
    percent: 3,
    offerCompaction: false,
    breakdown: [],
    ...overrides,
  };
}

describe('renderContextMeterMarkup: unknown rendering', () => {
  it('shows no number and no progressbar when the window is unknown', () => {
    const html = renderContextMeterMarkup(
      {
        state: 'unknown',
        usedTokens: 500,
        totalTokens: null,
        percent: null,
        offerCompaction: false,
        breakdown: [],
      },
      identity,
    );
    expect(html).toContain('data-state="unknown"');
    expect(html).not.toContain('role="progressbar"');
    expect(html).not.toContain('500');
    expect(html).toContain('Unknown');
  });
});

describe('renderContextMeterMarkup: aria attributes', () => {
  it('exposes used, total and state as accessible progressbar attributes', () => {
    const html = renderContextMeterMarkup(
      result({ usedTokens: 29_000, totalTokens: 40_000, percent: 73, state: 'tight' }),
      identity,
    );
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuemin="0"');
    expect(html).toContain('aria-valuemax="40000"');
    expect(html).toContain('aria-valuenow="29000"');
    expect(html).toContain('aria-label="29000 of 40000 tokens used"');
    expect(html).toContain('data-state="tight"');
    expect(html).toContain('inline-size: 73%');
  });

  it('labels the breakdown list for assistive technology when one is supplied', () => {
    const html = renderContextMeterMarkup(
      result({ breakdown: [{ category: 'tools', tokens: 150 }] }),
      identity,
    );
    expect(html).toContain('id="contextMeterBreakdown"');
    expect(html).toMatch(/aria-label="[^"]+"[^>]*>.*<li>/su);
  });
});

describe('renderContextMeterMarkup: escaping', () => {
  it('routes every human-readable label through the translator', () => {
    const html = renderContextMeterMarkup(
      result({ breakdown: [{ category: 'history', tokens: 800 }], offerCompaction: true }),
      marked,
    );
    expect(html).toContain('[[Context]]');
    expect(html).toContain('[[Conversation history]]');
    expect(html).toContain(
      '[[This conversation is nearly full. Summarizing keeps it going without losing what matters.]]',
    );
    // The whole sentence is translated as one unit, then the numbers are
    // substituted into the translated result — not translated themselves.
    expect(html).toContain('[[1000 of 40000 tokens used]]');
  });

  it('never sends a raw token count through the translator as if it were text', () => {
    const html = renderContextMeterMarkup(
      result({ breakdown: [{ category: 'attachments', tokens: 800 }] }),
      marked,
    );
    expect(html).not.toContain('[[800]]');
    expect(html).toContain('>800<');
  });
});

describe('renderContextMeterMarkup: breakdown and compaction hint', () => {
  it('omits the breakdown list entirely when none was supplied', () => {
    const html = renderContextMeterMarkup(result(), identity);
    expect(html).not.toContain('contextMeterBreakdown');
  });

  it('shows the compaction hint only when the result offers it', () => {
    const quiet = renderContextMeterMarkup(result({ offerCompaction: false }), identity);
    expect(quiet).not.toContain('contextMeterCompactionHint');

    const offering = renderContextMeterMarkup(result({ offerCompaction: true }), identity);
    expect(offering).toContain('id="contextMeterCompactionHint"');
  });
});
