import * as vscode from 'vscode';

import type {
  BrowserEvidenceComment,
  BrowserEvidenceNetworkEntry,
  BrowserEvidenceReport,
  BrowserEvidenceStep,
} from '../core/browser-evidence-report.types';
import type {
  BrowserEvidenceCommentView,
  BrowserEvidenceLogLineView,
  BrowserEvidenceReportViewModel,
  BrowserEvidenceStepView,
} from './browser-evidence-view-model.types';

function toStepView(step: BrowserEvidenceStep): BrowserEvidenceStepView {
  return {
    stepId: step.stepId,
    label: vscode.l10n.t('{0} — {1}', step.operation, step.timestamp),
    ...(step.screenshotId === undefined ? {} : { screenshotId: step.screenshotId }),
    consoleFailureCount: step.consoleFailureCount,
    networkFailureCount: step.networkFailureCount,
    ...(step.failureText === undefined ? {} : { failureText: step.failureText }),
  };
}

function toConsoleLine(entry: { level: string; message: string }): BrowserEvidenceLogLineView {
  return { label: `[${entry.level}] ${entry.message}` };
}

function toNetworkLine(entry: BrowserEvidenceNetworkEntry): BrowserEvidenceLogLineView {
  const status = entry.status === undefined ? '' : ` ${String(entry.status)}`;
  const failure = entry.failureText === undefined ? '' : ` (${entry.failureText})`;
  return { label: `${entry.method} ${entry.url}${status}${failure}` };
}

function targetLabel(report: BrowserEvidenceReport, comment: BrowserEvidenceComment): string {
  const target = comment.target;
  if (target.kind === 'screenshot') return vscode.l10n.t('Screenshot');
  const step = report.steps.find((entry) => entry.stepId === target.stepId);
  return step === undefined ? vscode.l10n.t('Step') : vscode.l10n.t('Step: {0}', step.operation);
}

function toCommentView(
  report: BrowserEvidenceReport,
  comment: BrowserEvidenceComment,
): BrowserEvidenceCommentView {
  return {
    commentId: comment.commentId,
    targetLabel: targetLabel(report, comment),
    text: comment.text,
  };
}

/**
 * Turns one browser evidence report into plain-text view data (item 15,
 * "Browser evidence walkthrough"). Every field is a string or a number the
 * webview script renders with `textContent`; nothing here is markup, so the
 * untrusted content a browser page produced (console text, URLs, comments)
 * can never become an element.
 */
export function toBrowserEvidenceViewModel(
  report: BrowserEvidenceReport,
): BrowserEvidenceReportViewModel {
  return {
    reportId: report.reportId,
    summaryLabel: vscode.l10n.t(
      '{0} steps, {1} console errors, {2} network errors',
      String(report.steps.length),
      String(report.consoleEntries.length),
      String(report.networkEntries.length),
    ),
    steps: report.steps.map(toStepView),
    screenshots: report.screenshots.map((ref) => ({
      screenshotId: ref.screenshotId,
      stepId: ref.stepId,
      relativePath: ref.relativePath,
    })),
    consoleLines: report.consoleEntries.map(toConsoleLine),
    networkLines: report.networkEntries.map(toNetworkLine),
    comments: report.comments.map((comment) => toCommentView(report, comment)),
  };
}
