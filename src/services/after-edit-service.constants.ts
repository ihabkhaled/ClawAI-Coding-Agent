// invariant(responsiveness): how long an edit may wait for the editor before and after it.
export const BEFORE_EDIT_WAIT_MS = 1_500;
export const AFTER_EDIT_WAIT_MS = 4_000;

// invariant(responsiveness): all files of one edit share this; the rest stay as written.
export const FORMAT_BUDGET_MS = 10_000;
