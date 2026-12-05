/**
 * Caps on a browser evidence report (item 15, "Browser evidence walkthrough").
 *
 * None of these counts were given by the backlog item or its acceptance
 * criteria; they exist so one noisy page cannot turn a report into an
 * unbounded one. The caps keep the oldest entries and drop what is newest
 * past the bound, so a report always opens with what the run started with.
 */
export const MAX_BROWSER_EVIDENCE_STEPS = 200;
export const MAX_BROWSER_EVIDENCE_SCREENSHOTS = 50;
export const MAX_BROWSER_EVIDENCE_CONSOLE_ENTRIES = 300;
export const MAX_BROWSER_EVIDENCE_NETWORK_ENTRIES = 300;
export const MAX_BROWSER_EVIDENCE_CONSOLE_MESSAGE_CHARS = 2_000;
export const MAX_BROWSER_EVIDENCE_NETWORK_URL_CHARS = 2_048;

/** A comment is one remark; this is the most a report keeps at once. */
export const MAX_BROWSER_EVIDENCE_COMMENTS = 50;
export const MAX_BROWSER_EVIDENCE_COMMENT_CHARS = 2_000;

/**
 * Default retention window for a stored report and its screenshots.
 *
 * The backlog item names "retention rules" but the plan sets no period and
 * has no owner decision on record (see openIssues in the build report). One
 * week is a placeholder default only, kept in one named constant so an owner
 * value can replace it without touching the store's logic.
 */
export const DEFAULT_BROWSER_EVIDENCE_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
