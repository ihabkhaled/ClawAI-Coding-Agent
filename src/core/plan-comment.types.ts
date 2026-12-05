import type { ImplementationPlan } from './implementation-plan';

/**
 * Where a comment attaches: a plan step by id, or a line range in the
 * rendered document for prose the step headings do not cover.
 */
export type PlanCommentAnchor =
  | { readonly kind: 'task'; readonly taskId: string }
  | { readonly kind: 'line'; readonly startLine: number; readonly endLine: number };

/** A comment the user left, before it has been checked against a plan. */
export interface PlanCommentDraft {
  readonly anchor: PlanCommentAnchor;
  readonly text: string;
}

/** A comment accepted into a session. */
export interface PlanComment extends PlanCommentDraft {
  readonly commentId: string;
}

/**
 * The state of one round of review: the plan revision it was opened against,
 * the comments collected so far, and which revision (if any) the user has
 * approved as final.
 *
 * `approvedRevision` names a revision rather than carrying a boolean so that
 * an edit which changes `revision` revokes approval by itself —
 * `isPlanRevisionApproved` compares the two fields and needs no extra case
 * for "the plan changed since you approved it".
 */
export interface PlanCommentSession {
  readonly revision: string;
  readonly comments: readonly PlanComment[];
  readonly approvedRevision: string | null;
}

export type PlanCommentRefusal =
  'empty' | 'too-long' | 'too-many-comments' | 'unknown-task' | 'invalid-line-range';

export type PlanCommentResult =
  | { readonly ok: true; readonly session: PlanCommentSession }
  | { readonly ok: false; readonly refusal: PlanCommentRefusal };

export type PlanApprovalRefusal = 'stale-revision';

export type PlanApprovalResult =
  | { readonly ok: true; readonly session: PlanCommentSession }
  | { readonly ok: false; readonly refusal: PlanApprovalRefusal };

/** What a reviewed plan becomes, for the model to read the comments and revise. */
export interface PlanRevisionRequest {
  readonly revision: string;
  readonly plan: ImplementationPlan;
  readonly comments: readonly PlanComment[];
}
