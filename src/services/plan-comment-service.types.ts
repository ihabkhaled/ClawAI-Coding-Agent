import type {
  PlanComment,
  PlanCommentRefusal,
  PlanEditRefusal,
  PlanTextRefusal,
} from '../core/plan-comment.types';

/** The read-only document a plan is shown in, and the comments left on it. */
export interface PlanDocumentPort {
  /** Shows the document with this text, bringing it to the front. */
  show(text: string): Promise<void>;
  /** Replaces the text in place, without moving the user's focus. */
  update(text: string): void;
  comments(): readonly PlanComment[];
  clearComments(): void;
}

/** The newest answer of a conversation: in Plan mode, the plan. */
export interface PlanAnswer {
  readonly messageId: string;
  readonly text: string;
}

export interface PlanConversationPort {
  accountId(): string | undefined;
  activeThreadId(): string | undefined;
  newestAnswer(threadId: string): Promise<PlanAnswer | undefined>;
  /** Resolves when the run has ended, however it ended. */
  run(threadId: string, requestId: string, prompt: string): Promise<void>;
  cancel(requestId: string): Promise<void>;
}

/** What keeps the agent read-only until a plan is approved. */
export interface PlanExecutionLockPort {
  /** True once the agent really is read-only. */
  lock(): Promise<boolean>;
  /** True once the agent really may work again, in the mode the user had. */
  release(): Promise<boolean>;
}

export type PlanReviewOutcome =
  | 'approval-revoked'
  | 'busy'
  | 'edited'
  | 'executed'
  | 'no-conversation'
  | 'no-new-plan'
  | 'no-plan'
  | 'no-review'
  | 'not-locked'
  | 'nothing-to-send'
  | 'opened'
  | 'revised'
  | 'still-read-only'
  | 'unsent-comments'
  | `comment-${PlanCommentRefusal}`
  | `edit-${PlanEditRefusal}`
  | `plan-${PlanTextRefusal}`;

/** A line of the plan, as the user saw it when they chose to edit it. */
export interface PlanLineSnapshot {
  readonly revision: string;
  readonly text: string;
}
