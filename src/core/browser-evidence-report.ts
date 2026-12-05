import {
  MAX_BROWSER_EVIDENCE_COMMENT_CHARS,
  MAX_BROWSER_EVIDENCE_COMMENTS,
  MAX_BROWSER_EVIDENCE_CONSOLE_ENTRIES,
  MAX_BROWSER_EVIDENCE_CONSOLE_MESSAGE_CHARS,
  MAX_BROWSER_EVIDENCE_NETWORK_ENTRIES,
  MAX_BROWSER_EVIDENCE_NETWORK_URL_CHARS,
  MAX_BROWSER_EVIDENCE_SCREENSHOTS,
  MAX_BROWSER_EVIDENCE_STEPS,
} from './browser-evidence-report.constants';
import { redactText } from './redaction';

import type {
  BrowserEvidenceComment,
  BrowserEvidenceCommentTarget,
  BrowserEvidenceConsoleEntry,
  BrowserEvidenceLogLevel,
  BrowserEvidenceNetworkEntry,
  BrowserEvidenceReport,
  BrowserEvidenceReportInput,
  BrowserEvidenceScreenshotRef,
  BrowserEvidenceStep,
} from './browser-evidence-report.types';

/**
 * Turns one browser operation's result into the evidence Playwright's
 * `ConsoleMessage.type()` reports, bounded to the levels the report shows.
 */
export function toBrowserEvidenceLogLevel(consoleMessageType: string): BrowserEvidenceLogLevel {
  if (consoleMessageType === 'error' || consoleMessageType === 'assert') return 'error';
  if (consoleMessageType === 'warning') return 'warn';
  if (consoleMessageType === 'info') return 'info';
  return 'log';
}

function toStep(operation: BrowserEvidenceReportInput['operations'][number]): BrowserEvidenceStep {
  const hasScreenshot =
    operation.artifactPath !== undefined && operation.artifactHash !== undefined;
  return {
    stepId: operation.evidenceId,
    operation: operation.operation,
    timestamp: operation.timestamp,
    ...(operation.origin === undefined ? {} : { origin: operation.origin }),
    ...(hasScreenshot ? { screenshotId: operation.evidenceId } : {}),
    consoleFailureCount: operation.consoleFailures.length,
    networkFailureCount: operation.networkFailures.length,
  };
}

function toScreenshotRef(
  operation: BrowserEvidenceReportInput['operations'][number],
): BrowserEvidenceScreenshotRef | undefined {
  if (operation.artifactPath === undefined || operation.artifactHash === undefined)
    return undefined;
  return {
    screenshotId: operation.evidenceId,
    stepId: operation.evidenceId,
    relativePath: operation.artifactPath,
    hash: operation.artifactHash,
  };
}

function boundConsoleEntry(entry: BrowserEvidenceConsoleEntry): BrowserEvidenceConsoleEntry {
  return {
    ...entry,
    message: redactText(entry.message).slice(0, MAX_BROWSER_EVIDENCE_CONSOLE_MESSAGE_CHARS),
  };
}

function boundNetworkEntry(entry: BrowserEvidenceNetworkEntry): BrowserEvidenceNetworkEntry {
  return {
    ...entry,
    url: redactText(entry.url).slice(0, MAX_BROWSER_EVIDENCE_NETWORK_URL_CHARS),
    ...(entry.failureText === undefined
      ? {}
      : {
          failureText: redactText(entry.failureText).slice(
            0,
            MAX_BROWSER_EVIDENCE_CONSOLE_MESSAGE_CHARS,
          ),
        }),
  };
}

/**
 * Builds the one report a browser check produces: its steps, screenshots,
 * and console and network errors (item 15, "Browser evidence walkthrough").
 *
 * Pure: every string that came from the page or the network is redacted
 * here, before it ever reaches a store or a view. Every list is bounded to
 * its cap, oldest entries first, so one noisy page cannot grow the report
 * without limit.
 */
export function buildBrowserEvidenceReport(
  input: BrowserEvidenceReportInput,
): BrowserEvidenceReport {
  const operations = input.operations.slice(0, MAX_BROWSER_EVIDENCE_STEPS);
  return {
    reportId: input.reportId,
    sessionId: input.sessionId,
    createdAt: input.createdAt,
    steps: operations.map(toStep),
    screenshots: operations
      .map(toScreenshotRef)
      .filter((ref): ref is BrowserEvidenceScreenshotRef => ref !== undefined)
      .slice(0, MAX_BROWSER_EVIDENCE_SCREENSHOTS),
    consoleEntries: input.consoleEntries
      .slice(0, MAX_BROWSER_EVIDENCE_CONSOLE_ENTRIES)
      .map(boundConsoleEntry),
    networkEntries: input.networkEntries
      .slice(0, MAX_BROWSER_EVIDENCE_NETWORK_ENTRIES)
      .map(boundNetworkEntry),
    comments: [],
  };
}

function targetExists(
  report: BrowserEvidenceReport,
  target: BrowserEvidenceCommentTarget,
): boolean {
  if (target.kind === 'step') return report.steps.some((step) => step.stepId === target.stepId);
  return report.screenshots.some((ref) => ref.screenshotId === target.screenshotId);
}

/**
 * Adds a user's comment on a step or screenshot to the report (item 15: "The
 * user can comment on a screenshot or step and send it back").
 *
 * Refuses a comment whose target is not part of this report, and a blank
 * one: both are the caller's bug, not a case to redact and store anyway.
 * Past the comment cap, the oldest comment is dropped to make room — the
 * cap exists so a report cannot grow without limit, not so later remarks are
 * silently refused.
 */
export function addBrowserEvidenceComment(
  report: BrowserEvidenceReport,
  candidate: Omit<BrowserEvidenceComment, 'text'> & { readonly text: string },
): BrowserEvidenceReport {
  const text = candidate.text.trim();
  if (text.length === 0) throw new Error('Browser evidence comment text is empty');
  if (!targetExists(report, candidate.target)) {
    throw new Error('Browser evidence comment targets a step or screenshot not in this report');
  }
  const comment: BrowserEvidenceComment = {
    commentId: candidate.commentId,
    target: candidate.target,
    createdAt: candidate.createdAt,
    text: redactText(text).slice(0, MAX_BROWSER_EVIDENCE_COMMENT_CHARS),
  };
  const comments = [...report.comments, comment].slice(-MAX_BROWSER_EVIDENCE_COMMENTS);
  return { ...report, comments };
}
