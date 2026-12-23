/** Characters of code sent before the cursor, cut at a line start. */
export const INLINE_BEFORE_LIMIT = 3_000;
/** Characters of code sent after the cursor, cut at a line end. */
export const INLINE_AFTER_LIMIT = 1_000;
/** A longer line is minified or generated code; cutting it could cut a key in half. */
export const INLINE_LINE_LIMIT = 500;
/** The whole file is checked for secrets first, so a larger file is refused, not sampled. */
export const INLINE_FILE_LIMIT = 200_000;

export const INLINE_ANSWER_LINES = 20;
export const INLINE_ANSWER_CHARACTERS = 1_500;
/** What the model writes when nothing belongs at the cursor. */
export const INLINE_NOTHING = '<nothing/>';

export const INLINE_CACHE_ENTRIES = 20;
export const INLINE_CACHE_AGE_MS = 300_000;

export const INLINE_BACKOFF_FIRST_MS = 30_000;
export const INLINE_BACKOFF_LONGEST_MS = 900_000;

export const INLINE_DAILY_DEFAULT = 50;
export const INLINE_DAILY_MAXIMUM = 1_000;
