/**
 * How much of a command's output one row may carry to the panel. The characters
 * are the size cap; the panel folds the lines and offers to show them all.
 */
export const TOOL_OUTPUT_LINES = 400;
export const TOOL_OUTPUT_CHARACTERS = 4_000;

/** The same for an edit's diff: unchanged lines around a change, lines in all, and one line's width. */
export const TOOL_DIFF_CONTEXT_LINES = 3;
export const TOOL_DIFF_LINES = 60;
export const TOOL_DIFF_LINE_CHARACTERS = 200;

/** File changes that have a text to compare. A rename or a copy shows none. */
export const TOOL_DIFF_OPERATIONS: readonly string[] = ['create', 'update', 'patch', 'delete'];

/**
 * A shell or `.env` assignment whose upper-case name ends like a secret's
 * (`DB_PASS=`, `STRIPE_SK=`), which the shared redactor does not all know.
 */
export const ENV_SECRET_ASSIGNMENT =
  /(\b[A-Z][A-Z0-9_]{0,128}_(?:PASS|SK|KEY|TOKEN|SECRET)["']?[ \t]{0,4}[:=][ \t]{0,4})(?:"[^"\r\n]*"|'[^'\r\n]*'|[^\s"',}]+)/gu;
