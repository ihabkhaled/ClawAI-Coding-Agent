import * as vscode from 'vscode';

import { hunkReviewMessage, hunkReviewRequestSchema } from './hunk-review-messages';

import type { RegisterFeature } from '../feature-host.types';
import type { HunkReviewBoard } from '../hunk-review-board';
import type { HunkReviewRequest } from './hunk-review-messages.types';

const EXTRA_ID = 'hunk-review';

function parseRequest(payload: unknown): HunkReviewRequest {
  const parsed = hunkReviewRequestSchema.safeParse(payload);
  if (!parsed.success) {
    throw new Error(vscode.l10n.t('The ClawAI view sent an invalid request.'));
  }
  return parsed.data;
}

/** A decision for a review that is already over does nothing. */
function applyDecision(board: HunkReviewBoard, request: HunkReviewRequest): void {
  if (request.type === 'decide') {
    board.decide(request.reviewId, request.changeId, request.accepted);
  } else if (request.type === 'decideAll') {
    board.decideAll(request.reviewId, request.accepted);
  }
}

/**
 * Lists the changes of the edit waiting for approval, each with its own accept
 * and reject. The approval itself stays where it was: nothing here writes.
 */
export const registerHunkReview: RegisterFeature = (host) => {
  const board = host.safeEdits.hunkReviews;
  return [
    board.onDidChange((event) => {
      host.chatView.postExtra(EXTRA_ID, hunkReviewMessage(event)).catch((error: unknown) => {
        host.logger.error('The change review could not reach the panel.', error);
      });
    }),
    host.chatView.extras.on(EXTRA_ID, async (payload, panel) => {
      // Decided before the first await: an approval click right after this one
      // must already see it.
      const request = parseRequest(payload);
      applyDecision(board, request);
      const review = board.current;
      if (review === undefined) {
        await panel.reply(hunkReviewMessage({ type: 'closed' }));
        // A panel opened during the review missed its start; answer it with the whole list.
      } else if (request.type === 'sync') {
        await panel.reply(hunkReviewMessage({ type: 'opened', review }));
      }
    }),
  ];
};
