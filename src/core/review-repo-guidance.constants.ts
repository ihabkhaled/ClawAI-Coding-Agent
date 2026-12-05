/** The only file this reads, and only from the workspace root the review runs in. */
export const REVIEW_GUIDANCE_FILENAME = 'REVIEW.md';

/**
 * A `REVIEW.md` past this size is ignored rather than partially parsed.
 *
 * The cap exists so a huge file cannot cost the orchestration a meaningful
 * amount of work before guidance is even applied; it is not a security
 * boundary, since the guidance can only ever narrow, never grant.
 */
export const MAX_REVIEW_GUIDANCE_CHARS = 4_000;

/** The one directive `REVIEW.md` may give: which dimensions to focus on. */
export const REVIEW_GUIDANCE_FOCUS_LINE_PATTERN = /^\s*focus\s*:\s*(.+)$/imu;
