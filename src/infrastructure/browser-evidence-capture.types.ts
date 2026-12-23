/**
 * The slice of Playwright's `ConsoleMessage`, `Request` and `Page` this
 * adapter reads. Narrowed rather than imported from `playwright-core`
 * directly, the way `LiveBrowserPage` (browser-live-pages.types.ts) narrows
 * `Page`: the real Playwright objects satisfy these shapes structurally, and
 * a test double needs only these few methods, not the whole driver API.
 */
export interface BrowserEvidenceCaptureConsoleMessage {
  type(): string;
  text(): string;
}

export interface BrowserEvidenceCaptureRequestFailure {
  readonly errorText: string;
}

export interface BrowserEvidenceCaptureResponse {
  status(): number;
}

export interface BrowserEvidenceCaptureRequest {
  method(): string;
  url(): string;
  failure(): BrowserEvidenceCaptureRequestFailure | null;
  existingResponse(): BrowserEvidenceCaptureResponse | null;
}

export interface BrowserEvidenceCapturePage {
  on(event: 'console', listener: (message: BrowserEvidenceCaptureConsoleMessage) => void): void;
  on(event: 'pageerror', listener: (error: Error) => void): void;
  on(
    event: 'requestfinished' | 'requestfailed',
    listener: (request: BrowserEvidenceCaptureRequest) => void,
  ): void;
  off(event: 'console', listener: (message: BrowserEvidenceCaptureConsoleMessage) => void): void;
  off(event: 'pageerror', listener: (error: Error) => void): void;
  off(
    event: 'requestfinished' | 'requestfailed',
    listener: (request: BrowserEvidenceCaptureRequest) => void,
  ): void;
}

export interface BrowserEvidenceCaptureOptions {
  /** Overridable for tests; defaults to the wall clock. */
  readonly now?: () => string;
  /**
   * Keeps only console errors and requests that failed or were answered with
   * 400 or more, so ordinary traffic cannot use up the caps before the error.
   */
  readonly errorsOnly?: boolean;
}
