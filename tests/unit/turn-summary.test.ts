import { describe, expect, it } from 'vitest';

import { changeState } from '../../src/core/change-order-ledger';
import { lineStats, turnSummary } from '../../src/core/turn-summary';

const state = (text: string) => changeState(new TextEncoder().encode(text));

describe('lineStats', () => {
  it.each([
    ['', 'a\nb\n', 2, 0],
    ['a\nb\n', '', 0, 2],
    ['a\nb', 'b\r\na', 0, 0],
    ['a\n', 'b\n', 1, 1],
  ])('counts %j to %j', (before, after, added, removed) => {
    expect(lineStats(before, after)).toEqual({ added, removed });
  });
});

describe('turnSummary', () => {
  it('adds the stretches of one file and leaves a file that cannot open without counts', () => {
    const row = { id: 'a', path: 'a.ts', live: false, weight: 0 };
    const summary = turnSummary({
      rows: [
        { ...row, before: state(''), after: state('1\n2') },
        { ...row, before: state('1\n2'), after: state('1') },
      ],
      unopened: ['logo.png'],
      editedElsewhere: [],
      units: [
        { id: 'a', path: 'a.ts', rootKey: 'w', operations: [] },
        { id: 'b', path: 'logo.png', rootKey: 'w', operations: [] },
      ],
    });

    expect(summary).toEqual({
      files: [{ path: 'a.ts', added: 2, removed: 1 }, { path: 'logo.png' }],
      added: 2,
      removed: 1,
    });
  });
});
