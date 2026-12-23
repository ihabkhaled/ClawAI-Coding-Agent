/**
 * One plan under review.
 *
 * `approvedRevision` names a revision rather than carrying a boolean, so an
 * approval can only ever mean the exact text it was given for.
 */
export interface PlanReviewSession {
  readonly revision: string;
  readonly text: string;
  readonly approvedRevision: string | null;
}

/** A comment the user left on a range of plan lines, counted from zero. */
export interface PlanComment {
  readonly startLine: number;
  readonly endLine: number;
  readonly text: string;
}

export type PlanTextRefusal = 'empty' | 'too-long';

export type PlanSessionResult =
  | { readonly ok: true; readonly session: PlanReviewSession }
  | { readonly ok: false; readonly refusal: PlanTextRefusal };

export type PlanCommentRefusal = 'empty' | 'invalid-line-range' | 'too-long' | 'too-many-comments';

export type PlanEditRefusal =
  'invalid-line' | 'multiple-lines' | 'stale-revision' | 'too-long' | 'unchanged';

export type PlanEditResult =
  | { readonly ok: true; readonly session: PlanReviewSession }
  | { readonly ok: false; readonly refusal: PlanEditRefusal };

export type PlanApprovalResult =
  | { readonly ok: true; readonly session: PlanReviewSession }
  | { readonly ok: false; readonly refusal: 'stale-revision' };

export interface PlanRevisionRequestInput {
  readonly session: PlanReviewSession;
  readonly comments: readonly PlanComment[];
  /** Whether the user changed lines of the plan themselves. */
  readonly edited: boolean;
  /** An unguessable word: plan text must not be able to close its own block. */
  readonly boundary: string;
}
