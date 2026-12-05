import * as vscode from 'vscode';

import { addBrowserEvidenceComment } from '../core/browser-evidence-report';

import type {
  BrowserEvidenceComment,
  BrowserEvidenceReport,
} from '../core/browser-evidence-report.types';
import type {
  BrowserEvidenceCommentCandidate,
  BrowserEvidenceFollowUpMessage,
} from './browser-evidence-comment.types';

/**
 * Turns a user's comment on a browser evidence step or screenshot into the
 * report it is attached to, plus the message that goes back to the agent
 * (item 15, "Browser evidence walkthrough": "The user can comment on a
 * screenshot or step and send it back").
 *
 * What delivers `followUp.text` to a running agent — a new chat turn, or a
 * message injected mid-run — is not decided by the plan; this only builds
 * the message, it does not send it (see openIssues in the build report).
 */
export function recordBrowserEvidenceComment(
  report: BrowserEvidenceReport,
  candidate: BrowserEvidenceCommentCandidate,
): { readonly report: BrowserEvidenceReport; readonly followUp: BrowserEvidenceFollowUpMessage } {
  const updated = addBrowserEvidenceComment(report, candidate);
  const comment = updated.comments.find((entry) => entry.commentId === candidate.commentId);
  if (comment === undefined) {
    throw new Error('Browser evidence comment was dropped by its own retention cap');
  }
  return { report: updated, followUp: toFollowUpMessage(updated, comment) };
}

function toFollowUpMessage(
  report: BrowserEvidenceReport,
  comment: BrowserEvidenceComment,
): BrowserEvidenceFollowUpMessage {
  const target = comment.target;
  if (target.kind === 'screenshot') {
    return {
      text: vscode.l10n.t(
        'The user commented on a screenshot from the browser check: {0}',
        comment.text,
      ),
      screenshotId: target.screenshotId,
    };
  }
  const step = report.steps.find((entry) => entry.stepId === target.stepId);
  const text = vscode.l10n.t(
    'The user commented on the "{0}" step of the browser check: {1}',
    step?.operation ?? target.stepId,
    comment.text,
  );
  return step?.screenshotId === undefined ? { text } : { text, screenshotId: step.screenshotId };
}
