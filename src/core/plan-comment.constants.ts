/**
 * Limits for one round of commenting on a plan before it runs.
 *
 * Sized like the other free-text fields a plan carries (see `implementation-plan.ts`
 * `riskSchema.description`): long enough for real feedback, bounded against abuse.
 */
export const MIN_PLAN_COMMENT_LENGTH = 1;
export const MAX_PLAN_COMMENT_LENGTH = 4_000;

/** Caps one review round so a pathological number of threads cannot wedge the session. */
export const MAX_PLAN_COMMENTS_PER_SESSION = 200;
