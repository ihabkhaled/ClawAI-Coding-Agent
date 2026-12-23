/** One step of the walkthrough, as a label a webview can show with `textContent`. */
export interface BrowserEvidenceStepView {
  readonly stepId: string;
  readonly label: string;
  readonly screenshotId?: string;
  readonly consoleFailureCount: number;
  readonly networkFailureCount: number;
  readonly failureText?: string;
}

/** A screenshot reference the webview can resolve to an `<img>` source itself. */
export interface BrowserEvidenceScreenshotView {
  readonly screenshotId: string;
  readonly stepId: string;
  readonly relativePath: string;
}

/** One console or network line, pre-formatted as plain text. */
export interface BrowserEvidenceLogLineView {
  readonly label: string;
}

/** One comment, with its target already resolved to a human label. */
export interface BrowserEvidenceCommentView {
  readonly commentId: string;
  readonly targetLabel: string;
  readonly text: string;
}

/**
 * Everything a browser evidence report's view needs, already turned into
 * plain strings. No field here is HTML: a webview renders every one of them
 * with `textContent`, never `innerHTML` (item 15, "Browser evidence
 * walkthrough").
 */
export interface BrowserEvidenceReportViewModel {
  readonly reportId: string;
  readonly summaryLabel: string;
  readonly steps: readonly BrowserEvidenceStepView[];
  readonly screenshots: readonly BrowserEvidenceScreenshotView[];
  readonly consoleLines: readonly BrowserEvidenceLogLineView[];
  readonly networkLines: readonly BrowserEvidenceLogLineView[];
  readonly comments: readonly BrowserEvidenceCommentView[];
}
