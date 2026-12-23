/** How the watch for pull requests is bounded. */
export const PULL_REQUEST_REVIEW_POLICY = {
  firstDelayMs: 15_000,
  /** A failing check doubles its wait up to here. */
  maxDelayMs: 7_200_000,
  /** After this many failures in a row the watch stops until the person asks again. */
  maxConsecutiveErrors: 6,
  /** Reviews one day may start by itself (the setting's default); after that they are offered instead. */
  maxAutomaticReviews: 10,
} as const;

export const PULL_REQUEST_REVIEW_INTERVAL_MINUTES = { min: 5, max: 240, fallback: 15 } as const;

export const PULL_REQUEST_LIST_LIMIT = 30;
export const PULL_REQUEST_LIST_FIELDS = 'number,title,headRefOid,isDraft';

/** Review requests of this person, and pull requests they reviewed before (which may have moved). */
export const REVIEW_REQUESTED_SEARCH = 'review-requested:@me';
export const REVIEWED_BEFORE_SEARCH = 'reviewed-by:@me';

/** Leaves room for the instructions under the one-question limit of the model helper. */
export const PULL_REQUEST_REVIEW_DIFF_CHARS = 80_000;
export const PULL_REQUEST_REVIEW_DESCRIPTION_CHARS = 2_000;
export const PULL_REQUEST_REVIEW_MAX_FINDINGS = 50;

/** Shorter than the limit of a review, so the whole text fits in the dialog that asks. */
export const PULL_REQUEST_REVIEW_COMMENT_CHARS = 3_500;

export const PULL_REQUEST_REVIEW_MAX_RECORDS = 300;
