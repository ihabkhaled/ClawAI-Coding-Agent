import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...values: (number | string)[]) =>
      values.reduce<string>(
        (result, value, index) => result.replace(`{${String(index)}}`, String(value)),
        message,
      ),
  },
}));

import { splitReviewChanges } from '../../src/core/edit-review';
import { registerHunkReview } from '../../src/services/features/hunk-review-feature';
import { hunkReviewMessage } from '../../src/services/features/hunk-review-messages';
import { HunkReviewBoard } from '../../src/services/hunk-review-board';
import { hunkReviewExtra } from '../../src/webview/extras/hunk-review-extra';

import type { ChatExtraHandler } from '../../src/webview/chat-extras.types';

const changes = splitReviewChanges([
  { path: 'a.ts', before: 'a\nb\nc\n', after: 'A\nb\nC\n' },
  { path: 'new.ts', before: null, after: 'x\n' },
]);

function setup() {
  const board = new HunkReviewBoard();
  const posted: unknown[] = [];
  const replies: unknown[] = [];
  let handler: ChatExtraHandler = async () => undefined;
  registerHunkReview({
    safeEdits: { hunkReviews: board },
    logger: { error: vi.fn() },
    chatView: {
      postExtra: async (_id: string, payload: unknown) => {
        posted.push(payload);
      },
      extras: {
        on: (_id: string, registered: ChatExtraHandler) => {
          handler = registered;
          return { dispose: () => undefined };
        },
      },
    },
  } as never);
  const send = (payload: unknown) =>
    handler(payload, {
      sessionId: 'panel',
      reply: async (answer) => {
        replies.push(answer);
      },
    });
  return { board, posted, replies, send };
}

describe('hunk review feature', () => {
  it('lists the changes, takes a decision and reports it', async () => {
    const { board, posted, send } = setup();
    const reviewId = board.open(changes);
    expect(posted[0]).toMatchObject({
      type: 'opened',
      reviewId,
      summary: '3 of 3 changes kept',
      changes: [
        { id: '0.0', label: 'Line 1', counts: '+1 -1', path: 'a.ts' },
        { id: '0.1', label: 'Line 3' },
        { id: '1.0', label: 'New file', counts: '+1 -0' },
      ],
    });

    await send({ type: 'decide', reviewId, changeId: '0.1', accepted: false });

    expect([...board.rejectedIn(reviewId)]).toEqual(['0.1']);
    expect(posted[1]).toEqual({
      type: 'decided',
      reviewId,
      rejectedIds: ['0.1'],
      summary: '2 of 3 changes kept',
    });
  });

  it('has the decision before the handler first waits', () => {
    const { board, send } = setup();
    const reviewId = board.open(changes);
    void send({ type: 'decideAll', reviewId, accepted: false });
    expect(board.rejectedIn(reviewId).size).toBe(3);
  });

  it('answers a panel that opened late, and one that asks when nothing is open', async () => {
    const { board, replies, send } = setup();
    await send({ type: 'sync' });
    const reviewId = board.open(changes);
    board.decide(reviewId, '0.0', false);
    await send({ type: 'sync' });
    expect(replies).toEqual([
      { type: 'closed' },
      expect.objectContaining({ type: 'opened', rejectedIds: ['0.0'] }),
    ]);
  });

  it.each([
    undefined,
    { type: 'approve' },
    { type: 'decide', reviewId: 'x', changeId: '0.0', accepted: false },
    { type: 'sync', extra: true },
  ])('refuses a malformed message %j', async (payload) => {
    const { board, send } = setup();
    const reviewId = board.open(changes);
    await expect(send(payload)).rejects.toThrow('The ClawAI view sent an invalid request.');
    expect(board.rejectedIn(reviewId).size).toBe(0);
  });

  it('bounds what it sends of a huge change and says so', () => {
    const board = new HunkReviewBoard();
    const after = `${'x'.repeat(5_000)}\n`.repeat(500);
    board.open(splitReviewChanges([{ path: 'big.ts', before: null, after }]));
    const review = board.current;
    if (review === undefined) throw new Error('The review is not open.');
    const message = hunkReviewMessage({ type: 'opened', review });
    if (message.type !== 'opened') throw new Error('Expected the full list.');
    expect(message.changes[0]?.truncated).toBe(true);
    expect(JSON.stringify(message).length).toBeLessThan(10_000);
  });
});

describe('hunk review extra', () => {
  it('is only active while a file change waits for approval', () => {
    const payload = (kind?: string) =>
      hunkReviewExtra.payload?.({
        approvalRequest: kind === undefined ? undefined : { kind },
      } as never);
    expect(payload('finalDiff')).toEqual({ type: 'approval', active: true });
    expect(payload('externalFinalDiff')).toEqual({ type: 'approval', active: true });
    expect(payload('protectedFinalDiff')).toEqual({ type: 'approval', active: true });
    expect(payload('commandExecution')).toEqual({ type: 'approval', active: false });
    expect(payload()).toEqual({ type: 'approval', active: false });
  });

  it('starts hidden, buttons included', () => {
    const html = hunkReviewExtra.markup?.((message) => message) ?? '';
    expect(html).toMatch(/<section id="hunkReview"[^>]* hidden>/u);
    expect(html.match(/<button[^>]* hidden>/gu)).toHaveLength(2);
  });
});
