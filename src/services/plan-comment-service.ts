import { randomUUID } from 'node:crypto';

import {
  approvePlanRevision,
  buildPlanExecutionPrompt,
  buildPlanRevisionPrompt,
  createPlanReviewSession,
  editPlanLine,
  isPlanApproved,
  planCommentRefusal,
  planLines,
  revokePlanApproval,
} from '../core/plan-comment';

import type { PlanComment, PlanReviewSession } from '../core/plan-comment.types';
import type {
  PlanConversationPort,
  PlanDocumentPort,
  PlanExecutionLockPort,
  PlanLineSnapshot,
  PlanReviewOutcome,
} from './plan-comment-service.types';

interface OpenPlanReview {
  readonly accountId: string | undefined;
  readonly threadId: string;
  /** The answer the plan came from, and its text before the user edited it. */
  readonly messageId: string;
  readonly sourceText: string;
  session: PlanReviewSession;
}

/**
 * One plan under review: open it, comment and edit, send it back, approve it.
 *
 * The agent is locked read-only from the moment the plan opens until the user
 * approves the revision on screen, and again the moment an approved plan is
 * edited. Every failure on the way leaves the lock closed.
 */
export class PlanCommentService {
  private open: OpenPlanReview | undefined;
  /** A step that must not interleave with another: opening, revising, approving. */
  private busy = false;
  /** The request carrying out the approved plan, while it runs. */
  private executing: string | undefined;

  constructor(
    private readonly documents: PlanDocumentPort,
    private readonly conversation: PlanConversationPort,
    private readonly executionLock: PlanExecutionLockPort,
  ) {}

  review(): Promise<PlanReviewOutcome> {
    if (this.executing !== undefined) return Promise.resolve('busy');
    return this.exclusive(async () => {
      const threadId = this.conversation.activeThreadId();
      if (threadId === undefined) return 'no-conversation';
      const answer = await this.conversation.newestAnswer(threadId);
      if (answer === undefined) return 'no-plan';
      const existing = this.current();
      if (existing?.threadId === threadId && existing.messageId === answer.messageId) {
        if (!isPlanApproved(existing.session) && !(await this.executionLock.lock())) {
          return 'not-locked';
        }
        await this.documents.show(existing.session.text);
        return 'opened';
      }
      const created = createPlanReviewSession(answer.text);
      if (!created.ok) return `plan-${created.refusal}`;
      if (!(await this.executionLock.lock())) return 'not-locked';
      this.documents.clearComments();
      this.open = {
        accountId: this.conversation.accountId(),
        threadId,
        messageId: answer.messageId,
        sourceText: created.session.text,
        session: created.session,
      };
      await this.documents.show(created.session.text);
      return 'opened';
    });
  }

  /** Whether a new comment may be added; `undefined` when it may. */
  commentRefusal(comment: PlanComment): PlanReviewOutcome | undefined {
    const open = this.current();
    if (open === undefined) return 'no-review';
    if (this.busy) return 'busy';
    const refusal = planCommentRefusal(open.session, this.documents.comments(), comment);
    return refusal === undefined ? undefined : `comment-${refusal}`;
  }

  line(index: number): PlanLineSnapshot | undefined {
    const session = this.current()?.session;
    const text = session === undefined ? undefined : planLines(session.text)[index];
    return session === undefined || text === undefined
      ? undefined
      : { revision: session.revision, text };
  }

  /** `revision` is the one the user was looking at when they started the edit. */
  async editLine(revision: string, index: number, text: string): Promise<PlanReviewOutcome> {
    const open = this.current();
    if (open === undefined) return 'no-review';
    if (this.busy) return 'busy';
    const wasApproved = isPlanApproved(open.session);
    const edited = editPlanLine(open.session, revision, index, text);
    if (!edited.ok) return `edit-${edited.refusal}`;
    open.session = edited.session;
    this.documents.update(edited.session.text);
    if (!wasApproved) return 'edited';
    return this.exclusive(async () =>
      (await this.stopExecution()) ? 'approval-revoked' : 'not-locked',
    );
  }

  /** Returns the comments and edits to the model and shows the plan it answers with. */
  sendComments(): Promise<PlanReviewOutcome> {
    return this.exclusive(async () => {
      const open = this.current();
      if (open === undefined) return 'no-review';
      const comments = this.documents.comments();
      const edited = open.session.text !== open.sourceText;
      if (comments.length === 0 && !edited) return 'nothing-to-send';
      open.session = revokePlanApproval(open.session);
      if (!(await this.stopExecution())) return 'not-locked';
      const prompt = buildPlanRevisionPrompt({
        session: open.session,
        comments,
        edited,
        boundary: randomUUID(),
      });
      await this.conversation.run(open.threadId, randomUUID(), prompt);
      return this.adoptRevision(open);
    });
  }

  /** The revision an approval would be for, or why nothing can be approved now. */
  approvable():
    | { readonly ok: true; readonly revision: string }
    | { readonly ok: false; readonly outcome: PlanReviewOutcome } {
    const open = this.current();
    if (open === undefined) return { ok: false, outcome: 'no-review' };
    if (this.busy || this.executing !== undefined) return { ok: false, outcome: 'busy' };
    if (this.documents.comments().length > 0) return { ok: false, outcome: 'unsent-comments' };
    return { ok: true, revision: open.session.revision };
  }

  /** Approves exactly `revision` and carries it out. Resolves when the run has ended. */
  async approve(revision: string): Promise<PlanReviewOutcome> {
    const ready = this.approvable();
    if (!ready.ok) return ready.outcome;
    const open = this.current();
    if (open === undefined) return 'no-review';
    const approved = approvePlanRevision(open.session, revision);
    if (!approved.ok) return 'edit-stale-revision';
    const requestId = randomUUID();
    const released = await this.exclusive(async () => {
      if (!(await this.executionLock.release())) {
        await this.executionLock.lock();
        return 'still-read-only';
      }
      open.session = approved.session;
      this.executing = requestId;
      return 'executed';
    });
    if (released !== 'executed') return released;
    try {
      await this.conversation.run(
        open.threadId,
        requestId,
        buildPlanExecutionPrompt(approved.session, randomUUID()),
      );
      return 'executed';
    } catch (error: unknown) {
      // The run never started, so the approval was not used: close the lock again.
      open.session = revokePlanApproval(open.session);
      await this.executionLock.lock();
      throw error;
    } finally {
      if (this.executing === requestId) this.executing = undefined;
    }
  }

  /** The open review, unless another account has signed in since. */
  private current(): OpenPlanReview | undefined {
    if (this.open !== undefined && this.open.accountId !== this.conversation.accountId()) {
      this.open = undefined;
      this.documents.clearComments();
      this.documents.update('');
    }
    return this.open;
  }

  private async adoptRevision(open: OpenPlanReview): Promise<PlanReviewOutcome> {
    const answer = await this.conversation.newestAnswer(open.threadId);
    if (this.current() !== open) return 'no-review';
    // A failed or stopped run leaves the old answer newest; the comments stay.
    if (answer === undefined || answer.messageId === open.messageId) return 'no-new-plan';
    const created = createPlanReviewSession(answer.text);
    if (!created.ok) return `plan-${created.refusal}`;
    this.documents.clearComments();
    this.open = {
      accountId: open.accountId,
      threadId: open.threadId,
      messageId: answer.messageId,
      sourceText: created.session.text,
      session: created.session,
    };
    await this.documents.show(created.session.text);
    return 'revised';
  }

  /** Closes the lock first, then stops the run; the run is stopped even if the lock fails. */
  private async stopExecution(): Promise<boolean> {
    const requestId = this.executing;
    this.executing = undefined;
    try {
      return await this.executionLock.lock();
    } finally {
      if (requestId !== undefined) await this.conversation.cancel(requestId);
    }
  }

  private async exclusive(step: () => Promise<PlanReviewOutcome>): Promise<PlanReviewOutcome> {
    if (this.busy) return 'busy';
    this.busy = true;
    try {
      return await step();
    } finally {
      this.busy = false;
    }
  }
}
