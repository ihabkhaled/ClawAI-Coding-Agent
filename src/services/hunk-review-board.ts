import { randomUUID } from 'node:crypto';

import type { ReviewChange } from '../core/edit-hunks.types';
import type {
  HunkReviewEvent,
  HunkReviewListener,
  OpenHunkReview,
} from './hunk-review-board.types';

/**
 * Holds the keep-or-reject decisions of the edit under review.
 *
 * Every change starts as kept: the approval button is still the one act that
 * writes anything, and it writes what is not rejected here. One review is open
 * at a time because the edit service reviews one edit at a time.
 */
export class HunkReviewBoard {
  private review: {
    id: string;
    changes: readonly ReviewChange[];
    rejectedIds: Set<string>;
  } | null = null;
  private readonly listeners = new Set<HunkReviewListener>();

  get current(): OpenHunkReview | undefined {
    return this.review ?? undefined;
  }

  open(changes: readonly ReviewChange[]): string {
    const review = { id: randomUUID(), changes, rejectedIds: new Set<string>() };
    this.review = review;
    this.emit({ type: 'opened', review });
    return review.id;
  }

  /** False when that review is over or never had that change. */
  decide(reviewId: string, changeId: string, accepted: boolean): boolean {
    const review = this.review;
    if (review?.id !== reviewId) return false;
    if (!review.changes.some((change) => change.id === changeId)) return false;
    if (accepted) review.rejectedIds.delete(changeId);
    else review.rejectedIds.add(changeId);
    this.emit({ type: 'decided', review });
    return true;
  }

  decideAll(reviewId: string, accepted: boolean): boolean {
    const review = this.review;
    if (review?.id !== reviewId) return false;
    review.rejectedIds = new Set(accepted ? [] : review.changes.map((change) => change.id));
    this.emit({ type: 'decided', review });
    return true;
  }

  /** A copy, so a click that arrives after the approval cannot change what is applied. */
  rejectedIn(reviewId: string): ReadonlySet<string> {
    return new Set(this.review?.id === reviewId ? this.review.rejectedIds : []);
  }

  close(reviewId: string): void {
    if (this.review?.id !== reviewId) return;
    this.review = null;
    this.emit({ type: 'closed' });
  }

  onDidChange(listener: HunkReviewListener): { dispose(): void } {
    this.listeners.add(listener);
    return { dispose: () => void this.listeners.delete(listener) };
  }

  private emit(event: HunkReviewEvent): void {
    for (const listener of this.listeners) listener(event);
  }
}
