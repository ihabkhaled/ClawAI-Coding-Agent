import { toBrowserEvidenceLogLevel } from '../core/browser-evidence-report';
import {
  MAX_BROWSER_EVIDENCE_CONSOLE_ENTRIES,
  MAX_BROWSER_EVIDENCE_NETWORK_ENTRIES,
} from '../core/browser-evidence-report.constants';

import type {
  BrowserEvidenceConsoleEntry,
  BrowserEvidenceNetworkEntry,
} from '../core/browser-evidence-report.types';
import type {
  BrowserEvidenceCaptureOptions,
  BrowserEvidenceCapturePage,
  BrowserEvidenceCaptureRequest,
} from './browser-evidence-capture.types';

/**
 * Collects console and network activity from a live browser page so a
 * browser evidence report can show more than the pass/fail text one
 * operation already returns (item 15, "Browser evidence walkthrough").
 *
 * This is the only module that attaches a listener to the Playwright page
 * for this feature: `playwright-browser-state-capture.ts` reads page state
 * on demand and has no console or network capture of its own. Collected
 * entries are not redacted here — the report builder (`core/browser-evidence-report.ts`)
 * owns redaction, so every entry is redacted exactly once, in one place.
 */
export class BrowserEvidenceCapture {
  private readonly consoleEntries: BrowserEvidenceConsoleEntry[] = [];
  private readonly networkEntries: BrowserEvidenceNetworkEntry[] = [];
  private readonly now: () => string;
  private readonly errorsOnly: boolean;

  private readonly onConsole = (message: { type(): string; text(): string }): void => {
    const level = toBrowserEvidenceLogLevel(message.type());
    if (this.errorsOnly && level !== 'error') return;
    this.addConsole(level, message.text());
  };

  /** An exception the page never caught: the browser does not log it as a console message. */
  private readonly onPageError = (error: Error): void => {
    this.addConsole('error', error.message);
  };

  private readonly onRequestSettled = (request: BrowserEvidenceCaptureRequest): void => {
    if (this.networkEntries.length >= MAX_BROWSER_EVIDENCE_NETWORK_ENTRIES) return;
    const failure = request.failure();
    const response = request.existingResponse();
    const failed = failure !== null || (response !== null && response.status() >= 400);
    if (this.errorsOnly && !failed) return;
    this.networkEntries.push({
      timestamp: this.now(),
      method: request.method(),
      url: request.url(),
      ...(response === null ? {} : { status: response.status() }),
      ...(failure === null ? {} : { failureText: failure.errorText }),
    });
  };

  constructor(
    private readonly page: BrowserEvidenceCapturePage,
    options: BrowserEvidenceCaptureOptions = {},
  ) {
    this.now = options.now ?? (() => new Date().toISOString());
    this.errorsOnly = options.errorsOnly ?? false;
    page.on('console', this.onConsole);
    page.on('pageerror', this.onPageError);
    page.on('requestfinished', this.onRequestSettled);
    page.on('requestfailed', this.onRequestSettled);
  }

  private addConsole(level: BrowserEvidenceConsoleEntry['level'], message: string): void {
    if (this.consoleEntries.length >= MAX_BROWSER_EVIDENCE_CONSOLE_ENTRIES) return;
    this.consoleEntries.push({ timestamp: this.now(), level, message });
  }

  /** Detaches the page listeners; nothing collected after this call. */
  stop(): void {
    this.page.off('console', this.onConsole);
    this.page.off('pageerror', this.onPageError);
    this.page.off('requestfinished', this.onRequestSettled);
    this.page.off('requestfailed', this.onRequestSettled);
  }

  /** Everything collected so far, oldest first. Safe to call more than once. */
  collect(): {
    readonly consoleEntries: readonly BrowserEvidenceConsoleEntry[];
    readonly networkEntries: readonly BrowserEvidenceNetworkEntry[];
  } {
    return { consoleEntries: [...this.consoleEntries], networkEntries: [...this.networkEntries] };
  }
}
