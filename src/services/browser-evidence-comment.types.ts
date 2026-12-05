import type { BrowserEvidenceCommentTarget } from '../core/browser-evidence-report.types';

/** What the caller supplies to add one comment; `recordComment` fills in nothing else. */
export interface BrowserEvidenceCommentCandidate {
  readonly commentId: string;
  readonly target: BrowserEvidenceCommentTarget;
  readonly text: string;
  readonly createdAt: string;
}

/**
 * The follow-up a comment produces, ready to send back to the agent as the
 * next turn. `screenshotId` is set when the comment is about a screenshot,
 * or about a step that has one, so the caller can attach the image.
 */
export interface BrowserEvidenceFollowUpMessage {
  readonly text: string;
  readonly screenshotId?: string;
}
