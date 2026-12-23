import type { ReviewChange } from '../core/edit-hunks.types';

/** The review that is waiting for a decision now. */
export interface OpenHunkReview {
  readonly id: string;
  readonly changes: readonly ReviewChange[];
  readonly rejectedIds: ReadonlySet<string>;
}

export type HunkReviewEvent =
  | { readonly type: 'closed' }
  | { readonly type: 'decided'; readonly review: OpenHunkReview }
  | { readonly type: 'opened'; readonly review: OpenHunkReview };

export type HunkReviewListener = (event: HunkReviewEvent) => void;
