import * as vscode from 'vscode';
import { z } from 'zod';

import { MAX_SHOWN_LINE_CHARACTERS, MAX_SHOWN_LINES } from './hunk-review-messages.constants';

import type { ReviewChange } from '../../core/edit-hunks.types';
import type { HunkReviewEvent, OpenHunkReview } from '../hunk-review-board.types';
import type {
  HunkReviewDecisions,
  HunkReviewItem,
  HunkReviewLine,
  HunkReviewMessage,
} from './hunk-review-messages.types';

export const hunkReviewRequestSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('sync') }).strict(),
  z
    .object({
      type: z.literal('decide'),
      reviewId: z.uuid(),
      changeId: z.string().regex(/^\d{1,4}\.\d{1,4}$/u),
      accepted: z.boolean(),
    })
    .strict(),
  z.object({ type: z.literal('decideAll'), reviewId: z.uuid(), accepted: z.boolean() }).strict(),
]);

function labelOf(change: ReviewChange): string {
  if (change.kind === 'create') return vscode.l10n.t('New file');
  if (change.kind === 'delete') return vscode.l10n.t('Deleted file');
  if (change.kind === 'rename') {
    return vscode.l10n.t('Renamed from {0}', change.previousPath ?? '');
  }
  return vscode.l10n.t('Line {0}', change.hunk.beforeStart + 1);
}

function shownLine(sign: HunkReviewLine['sign'], line: string): HunkReviewLine {
  return { sign, text: line.replace(/\r?\n$/u, '').slice(0, MAX_SHOWN_LINE_CHARACTERS) };
}

/** Half the room at least goes to each side, so a long removal never hides what replaces it. */
function shownLines(removed: readonly string[], added: readonly string[]): HunkReviewLine[] {
  const half = MAX_SHOWN_LINES / 2;
  const removedRoom = Math.max(half, MAX_SHOWN_LINES - added.length);
  const addedRoom = Math.max(half, MAX_SHOWN_LINES - removed.length);
  return [
    ...removed.slice(0, removedRoom).map((line) => shownLine('-', line)),
    ...added.slice(0, addedRoom).map((line) => shownLine('+', line)),
  ];
}

function itemOf(change: ReviewChange): HunkReviewItem {
  const { beforeLines, afterLines } = change.hunk;
  const lines = shownLines(beforeLines, afterLines);
  const cut = [...beforeLines, ...afterLines].some(
    (line) => line.trimEnd().length > MAX_SHOWN_LINE_CHARACTERS,
  );
  return {
    id: change.id,
    label: labelOf(change),
    path: change.rootKey === undefined ? change.path : `${change.rootKey}/${change.path}`,
    counts: `+${String(afterLines.length)} -${String(beforeLines.length)}`,
    lines,
    truncated: cut || lines.length < beforeLines.length + afterLines.length,
  };
}

function decisionsOf(review: OpenHunkReview): HunkReviewDecisions {
  const total = review.changes.length;
  return {
    reviewId: review.id,
    rejectedIds: [...review.rejectedIds],
    summary: vscode.l10n.t('{0} of {1} changes kept', total - review.rejectedIds.size, total),
  };
}

export function hunkReviewMessage(event: HunkReviewEvent): HunkReviewMessage {
  if (event.type === 'closed') return { type: 'closed' };
  const decisions = decisionsOf(event.review);
  return event.type === 'decided'
    ? { type: 'decided', ...decisions }
    : { type: 'opened', changes: event.review.changes.map(itemOf), ...decisions };
}
