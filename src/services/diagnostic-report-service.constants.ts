/** How often waiting reports are sent. A failure is never sent at once, so a run is never slowed. */
export const DIAGNOSTIC_FLUSH_INTERVAL_MS = 5 * 60_000;

/** The longest pause after the server could not be reached. */
export const DIAGNOSTIC_MAX_BACKOFF_MS = 60 * 60_000;

/** Answers that say the batch itself is wrong: sending it again cannot help. */
export const DIAGNOSTIC_BAD_BATCH_STATUSES: readonly number[] = [400, 413, 415];

/** Folder under the extension's global storage. */
export const DIAGNOSTIC_QUEUE_DIRECTORY = 'diagnostic-reports';

/** User setting under `clawAI`, and the consent recorded next to it. Both are needed. */
export const DIAGNOSTIC_REPORTS_SETTING = 'diagnosticReports';
export const DIAGNOSTIC_CONSENT_KEY = 'clawAI.diagnosticReportsConsent';
