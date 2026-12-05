import {
  MAX_REVIEW_GUIDANCE_CHARS,
  REVIEW_GUIDANCE_FOCUS_LINE_PATTERN,
} from './review-repo-guidance.constants';

import type { ReviewDimension } from './code-review.types';
import type { ReviewGuidanceResult } from './review-repo-guidance.types';

/**
 * Narrows a review's dimensions with `REVIEW.md`, and nothing else.
 *
 * The one directive this reads is a `focus:` line naming dimensions. Anything
 * else in the file — a tool name, a budget, an instruction to widen scope —
 * has no field to land in: the return type only ever carries a subset of
 * `requested`, so there is no code path that could hand a reviewer a tool or
 * a risk ceiling the caller did not already decide. A file over the size cap,
 * or with no recognisable `focus:` line, changes nothing — the review runs
 * with what was requested.
 */
export function applyReviewGuidance(
  reviewMarkdown: string | undefined,
  requested: readonly ReviewDimension[],
): ReviewGuidanceResult {
  const noNarrowing: ReviewGuidanceResult = {
    dimensions: requested,
    narrowed: false,
    ignoredTokens: [],
  };
  if (reviewMarkdown === undefined) return noNarrowing;
  const content = reviewMarkdown.trim();
  if (content.length === 0 || content.length > MAX_REVIEW_GUIDANCE_CHARS) return noNarrowing;

  const match = REVIEW_GUIDANCE_FOCUS_LINE_PATTERN.exec(content);
  if (match === null) return noNarrowing;
  const focusLine = match[1];
  if (focusLine === undefined) return noNarrowing;

  const tokens = focusLine
    .split(/[,\s]+/u)
    .map((token) => token.trim().toLowerCase())
    .filter((token) => token.length > 0);
  const named = new Set(tokens);
  const narrowedTo = requested.filter((dimension) => named.has(dimension));
  const ignoredTokens = tokens.filter((token) => !requested.includes(token as ReviewDimension));

  // An intersection that removed every requested dimension is treated as no
  // directive at all: narrowing a review to nothing is never what guidance
  // meant, and refusing to run the review outright is not this function's
  // call to make.
  if (narrowedTo.length === 0) return { ...noNarrowing, ignoredTokens };
  return { dimensions: narrowedTo, narrowed: narrowedTo.length < requested.length, ignoredTokens };
}
