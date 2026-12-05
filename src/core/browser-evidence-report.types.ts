import type { BrowserOperation } from './browser-operation';

/** The level a captured console message was logged at. */
export type BrowserEvidenceLogLevel = 'log' | 'info' | 'warn' | 'error';

/** One browser operation the run performed, as the report shows it. */
export interface BrowserEvidenceStep {
  readonly stepId: string;
  readonly operation: BrowserOperation['operation'];
  readonly timestamp: string;
  readonly origin?: string;
  readonly screenshotId?: string;
  readonly consoleFailureCount: number;
  readonly networkFailureCount: number;
}

/** Where a step's screenshot lives, and the hash it was captured with. */
export interface BrowserEvidenceScreenshotRef {
  readonly screenshotId: string;
  readonly stepId: string;
  readonly relativePath: string;
  readonly hash: string;
}

/** One line the page's console produced during the run, redacted and bounded. */
export interface BrowserEvidenceConsoleEntry {
  readonly timestamp: string;
  readonly level: BrowserEvidenceLogLevel;
  readonly message: string;
}

/** One request the page made during the run, redacted and bounded. */
export interface BrowserEvidenceNetworkEntry {
  readonly timestamp: string;
  readonly method: string;
  readonly url: string;
  readonly status?: number;
  readonly failureText?: string;
}

/** What a user comment on this report is about. */
export type BrowserEvidenceCommentTarget =
  | { readonly kind: 'step'; readonly stepId: string }
  | { readonly kind: 'screenshot'; readonly screenshotId: string };

/** A user's remark on one step or screenshot, meant to go back to the agent. */
export interface BrowserEvidenceComment {
  readonly commentId: string;
  readonly target: BrowserEvidenceCommentTarget;
  readonly text: string;
  readonly createdAt: string;
}

/**
 * The one report a browser check produces: its steps, screenshots, console
 * and network errors, and whatever comments the user has added so far.
 */
export interface BrowserEvidenceReport {
  readonly reportId: string;
  readonly sessionId: string;
  readonly createdAt: string;
  readonly steps: readonly BrowserEvidenceStep[];
  readonly screenshots: readonly BrowserEvidenceScreenshotRef[];
  readonly consoleEntries: readonly BrowserEvidenceConsoleEntry[];
  readonly networkEntries: readonly BrowserEvidenceNetworkEntry[];
  readonly comments: readonly BrowserEvidenceComment[];
}

/** What the builder needs to turn one run's browser evidence into a report. */
export interface BrowserEvidenceReportInput {
  readonly reportId: string;
  readonly sessionId: string;
  readonly createdAt: string;
  readonly operations: readonly BrowserEvidenceStepInput[];
  readonly consoleEntries: readonly BrowserEvidenceConsoleEntry[];
  readonly networkEntries: readonly BrowserEvidenceNetworkEntry[];
}

/** The slice of `BrowserEvidence` (core/browser-operation.ts) the builder reads. */
export interface BrowserEvidenceStepInput {
  readonly evidenceId: string;
  readonly timestamp: string;
  readonly operation: BrowserOperation['operation'];
  readonly origin?: string;
  readonly artifactPath?: string;
  readonly artifactHash?: string;
  readonly consoleFailures: readonly string[];
  readonly networkFailures: readonly string[];
}
