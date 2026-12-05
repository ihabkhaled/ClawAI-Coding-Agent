import type { ReviewDimension } from './code-review.types';

/**
 * What `REVIEW.md` changed about a review that was about to run.
 *
 * `dimensions` is always a subset of what was requested — guidance narrows,
 * it never adds a dimension nobody asked for, and the type here carries no
 * field a tool, a budget or a risk ceiling could be read from, because
 * guidance must never grant one.
 */
export interface ReviewGuidanceResult {
  readonly dimensions: readonly ReviewDimension[];
  readonly narrowed: boolean;
  /** Tokens on a `focus:` line that named something other than a known, requested dimension. */
  readonly ignoredTokens: readonly string[];
}
