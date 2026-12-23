/**
 * Limits for one round of commenting on a plan before it runs. Together they keep
 * a revision request under the 100,000 characters the backend takes in a message.
 */
export const MAX_PLAN_LENGTH = 50_000;
export const MAX_PLAN_LINES = 3_000;
export const MAX_PLAN_LINE_LENGTH = 4_000;
export const MAX_PLAN_COMMENT_LENGTH = 4_000;
export const MAX_PLAN_COMMENTS = 50;
export const MAX_PLAN_COMMENTS_LENGTH = 20_000;
