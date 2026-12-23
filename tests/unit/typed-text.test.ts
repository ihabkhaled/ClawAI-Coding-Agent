import { describe, expect, it } from 'vitest';

import { addSpan, covers, moveSpans } from '../../src/core/typed-text';

const span = { start: 10, end: 20 };

describe('moveSpans', () => {
  it('keeps a span before the change and moves one after it', () => {
    expect(moveSpans([span], { offset: 20, removed: 0, inserted: 5 })).toEqual([span]);
    expect(moveSpans([span], { offset: 0, removed: 2, inserted: 5 })).toEqual([
      { start: 13, end: 23 },
    ]);
  });

  it('cuts out text that a change put inside a span', () => {
    expect(moveSpans([span], { offset: 15, removed: 0, inserted: 3 })).toEqual([
      { start: 10, end: 15 },
      { start: 18, end: 23 },
    ]);
  });

  it('drops a span that was replaced', () => {
    expect(moveSpans([span], { offset: 0, removed: 100, inserted: 100 })).toEqual([]);
  });

  it('keeps what is left of a span that was partly replaced', () => {
    expect(moveSpans([span], { offset: 5, removed: 8, inserted: 2 })).toEqual([
      { start: 7, end: 14 },
    ]);
  });
});

describe('addSpan', () => {
  it('joins spans that touch and keeps others apart', () => {
    expect(addSpan([{ start: 0, end: 1 }], { start: 1, end: 2 })).toEqual([{ start: 0, end: 2 }]);
    expect(addSpan([{ start: 5, end: 6 }], { start: 1, end: 2 })).toEqual([
      { start: 1, end: 2 },
      { start: 5, end: 6 },
    ]);
  });
});

describe('covers', () => {
  it('needs one span to hold the whole range', () => {
    expect(covers([span], { start: 10, end: 20 })).toBe(true);
    expect(covers([span], { start: 9, end: 20 })).toBe(false);
  });
});
