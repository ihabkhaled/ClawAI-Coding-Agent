import { describe, expect, it, vi } from 'vitest';

import { splitReviewChanges } from '../../src/core/edit-review';
import { HunkReviewBoard } from '../../src/services/hunk-review-board';

const changes = splitReviewChanges([{ path: 'a.ts', before: 'a\nb\nc\n', after: 'A\nb\nC\n' }]);

describe('HunkReviewBoard', () => {
  it('keeps every change until one is rejected, and takes a rejection back', () => {
    const board = new HunkReviewBoard();
    const id = board.open(changes);
    expect(board.rejectedIn(id).size).toBe(0);
    expect(board.decide(id, '0.1', false)).toBe(true);
    expect([...board.rejectedIn(id)]).toEqual(['0.1']);
    board.decide(id, '0.1', true);
    expect(board.rejectedIn(id).size).toBe(0);
  });

  it('decides all at once', () => {
    const board = new HunkReviewBoard();
    const id = board.open(changes);
    board.decideAll(id, false);
    expect(board.rejectedIn(id).size).toBe(2);
    board.decideAll(id, true);
    expect(board.rejectedIn(id).size).toBe(0);
  });

  it('ignores an unknown change and a review that is over', () => {
    const board = new HunkReviewBoard();
    const first = board.open(changes);
    expect(board.decide(first, '9.9', false)).toBe(false);
    board.close(first);
    const second = board.open(changes);
    expect(board.decide(first, '0.0', false)).toBe(false);
    expect(board.decideAll(first, false)).toBe(false);
    board.close(first);
    expect(board.current?.id).toBe(second);
    expect(board.rejectedIn(second).size).toBe(0);
  });

  it('hands out decisions a later click cannot change', () => {
    const board = new HunkReviewBoard();
    const id = board.open(changes);
    const taken = board.rejectedIn(id);
    board.decide(id, '0.0', false);
    expect(taken.size).toBe(0);
  });

  it('announces each step until the listener leaves', () => {
    const board = new HunkReviewBoard();
    const listener = vi.fn();
    const registration = board.onDidChange(listener);
    const id = board.open(changes);
    board.decide(id, '0.0', false);
    board.close(id);
    expect(listener.mock.calls.map(([event]) => event.type)).toEqual([
      'opened',
      'decided',
      'closed',
    ]);
    registration.dispose();
    board.open(changes);
    expect(listener).toHaveBeenCalledTimes(3);
  });
});
