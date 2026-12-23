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
/** A page may invent its own request method, of any length. */
export const MAX_BROWSER_EVIDENCE_METHOD_CHARS = 40;

/** A comment is one remark; this is the most a report keeps at once. */
export const MAX_BROWSER_EVIDENCE_COMMENTS = 50;
export const MAX_BROWSER_EVIDENCE_COMMENT_CHARS = 2_000;

/** A failed step says why in one short line. */
export const MAX_BROWSER_EVIDENCE_FAILURE_CHARS = 500;

/** A screenshot larger than this is left out of the report rather than copied. */
export const MAX_BROWSER_EVIDENCE_SCREENSHOT_BYTES = 5 * 1024 * 1024;

/** Reports kept on this computer; the oldest goes first once there are more. */
export const MAX_BROWSER_EVIDENCE_REPORTS = 30;

/** Every report folder starts with this, which tells it from a browser session's folder. */
export const BROWSER_EVIDENCE_REPORT_PREFIX = 'report-';

/**
 * How long a report and its screenshots stay on this computer, in days. The
 * user changes it with `clawAI.browserEvidence.retentionDays`.
 */
export const DEFAULT_BROWSER_EVIDENCE_RETENTION_DAYS = 7;
export const MAX_BROWSER_EVIDENCE_RETENTION_DAYS = 30;
export const BROWSER_EVIDENCE_DAY_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_BROWSER_EVIDENCE_RETENTION_MS =
  DEFAULT_BROWSER_EVIDENCE_RETENTION_DAYS * BROWSER_EVIDENCE_DAY_MS;
