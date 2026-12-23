import { describe, expect, it } from 'vitest';

import { alignLineEndings, diffHunks, rebuildText, splitLines } from '../../src/core/edit-hunks';
import { MAX_DIFF_DISTANCE } from '../../src/core/edit-hunks.constants';

function numbered(count: number, prefix = 'line'): string {
  return Array.from({ length: count }, (_, index) => `${prefix} ${String(index)}\n`).join('');
}

const none = () => false;
const all = () => true;

describe('splitLines', () => {
  it.each(['', '\n', 'a', 'a\n', 'a\r\nb', '\n\n', 'a\rb\n'])('returns %j when joined', (text) => {
    expect(splitLines(text).join('')).toBe(text);
  });
});

describe('diffHunks', () => {
  it('finds each separate change with its place in the original', () => {
    const hunks = diffHunks('a\nb\nc\nd\ne\n', 'A\nb\nc\nd\nnew\ne\n');
    expect(hunks).toEqual([
      { beforeStart: 0, beforeLines: ['a\n'], afterLines: ['A\n'] },
      { beforeStart: 4, beforeLines: [], afterLines: ['new\n'] },
    ]);
  });

  it('has nothing to list for equal texts', () => {
    expect(diffHunks('same\n', 'same\n')).toEqual([]);
  });

  it('sees a lost last line ending as a change', () => {
    expect(diffHunks('a\nb\n', 'a\nb')).toEqual([
      { beforeStart: 1, beforeLines: ['b\n'], afterLines: ['b'] },
    ]);
  });

  it('reviews a region that differs too much as one change', () => {
    const before = numbered(MAX_DIFF_DISTANCE, 'old');
    const after = numbered(MAX_DIFF_DISTANCE, 'new');
    const hunks = diffHunks(`top\n${before}`, `top\n${after}`);
    expect(hunks).toHaveLength(1);
    expect(hunks[0]?.beforeStart).toBe(1);
  });
});

describe('rebuildText', () => {
  const cases: [string, string][] = [
    ['', 'a\n'],
    ['a\n', ''],
    ['a\nb', 'a\nb\nc\n'],
    ['a\nb\n', 'x\nb'],
    ['a\r\nb\r\nc\r\n', 'a\r\nB\r\nc\r\nd'],
    ['x\nx\nx\n', 'x\ny\nx\nx\nx\nz\n'],
    [numbered(50), numbered(50).replace('line 3\n', '').replace('line 40\n', 'forty\nmore\n')],
  ];

  it.each(cases)('gives back both sides exactly (%j to %j)', (before, after) => {
    const hunks = diffHunks(before, after);
    expect(rebuildText(before, hunks, none)).toBe(after);
    expect(rebuildText(before, hunks, all)).toBe(before);
  });

  it('gives back both sides for many generated edits', () => {
    // A fixed generator, so a failure repeats.
    let seed = 7;
    const next = (limit: number) => {
      seed = (seed * 48_271) % 2_147_483_647;
      return seed % limit;
    };
    const text = () =>
      Array.from({ length: next(12) }, () => 'abc'.charAt(next(3))).join('\n') +
      (next(2) === 0 ? '\n' : '');
    for (let round = 0; round < 300; round += 1) {
      const before = text();
      const after = text();
      const hunks = diffHunks(before, after);
      expect(rebuildText(before, hunks, none)).toBe(after);
      expect(rebuildText(before, hunks, all)).toBe(before);
    }
  });

  it('keeps only the accepted change', () => {
    const before = 'a\nb\nc\n';
    const hunks = diffHunks(before, 'A\nb\nC\n');
    expect(rebuildText(before, hunks, (hunk) => hunk.beforeStart === 0)).toBe('a\nb\nC\n');
  });
});

describe('alignLineEndings', () => {
  it('writes a proposal in the endings of its file', () => {
    expect(alignLineEndings('a\r\nb\r\n', 'a\nc\r\n')).toBe('a\r\nc\r\n');
    expect(alignLineEndings('a\nb\n', 'a\r\nc\n')).toBe('a\nc\n');
  });

  it('leaves the proposal alone when the file does not decide', () => {
    expect(alignLineEndings('one line', 'a\r\nb\n')).toBe('a\r\nb\n');
    expect(alignLineEndings('a\r\nb\n', 'a\nc\r\n')).toBe('a\nc\r\n');
  });
});
