import { renderImplementationPlanMarkdown } from '../core/implementation-plan';
import {
  addPlanComment,
  approvePlanRevision,
  buildPlanRevisionRequest,
  createPlanCommentSession,
  isPlanRevisionApproved,
  recordPlanEdit,
} from '../core/plan-comment';
import { embedPlanRevision, parsePlanDocument } from '../core/plan-revision';

import type { ImplementationPlan } from '../core/implementation-plan';
import type {
  PlanComment,
  PlanCommentRefusal,
  PlanCommentSession,
} from '../core/plan-comment.types';
import type { PlanDocumentHandle, PlanDocumentPort } from './plan-comment-service.types';

/** `collectRevision` could not build a request: some comments were refused. */
export interface PlanRevisionCollectionRefusal {
  readonly refusals: readonly PlanCommentRefusal[];
}

/** What a reviewed plan becomes, for the model to read the comments and revise. */
export interface PlanRevisionCollection {
  readonly revision: string;
  readonly plan: ImplementationPlan;
  readonly comments: readonly PlanComment[];
}

interface OpenPlanReview {
  readonly handle: PlanDocumentHandle;
  plan: ImplementationPlan;
  session: PlanCommentSession;
}

/**
 * Opens a plan as a document the user can comment on and edit steps in,
 * collects what they left there, and turns it into the request the model
 * reads back. Orchestrates the `PlanDocumentPort` adapter (VS Code, in
 * `../infrastructure/plan-document-adapter.ts`) with the pure logic in
 * `../core/plan-comment`; it owns no policy of its own — in particular,
 * nothing here executes the plan or decides when the model is called.
 */
export class PlanCommentService {
  private open: OpenPlanReview | undefined;

  constructor(private readonly documents: PlanDocumentPort) {}

  /** Opens `plan` for review, replacing any review already open. */
  async review(plan: ImplementationPlan): Promise<void> {
    this.open?.handle.dispose();
    const handle = await this.documents.open(
      embedPlanRevision(renderImplementationPlanMarkdown(plan), plan),
    );
    this.open = { handle, plan, session: createPlanCommentSession(plan) };
  }

  /**
   * Reads back the document's edits and comments, folds them into the
   * session, and returns the request to send the model.
   *
   * `undefined` when nothing is open yet; a refusal list when a comment
   * could not be accepted (the edited plan itself is still adopted either
   * way, since a bad comment is not a reason to lose a step edit).
   */
  collectRevision(): PlanRevisionCollection | PlanRevisionCollectionRefusal | undefined {
    const open = this.open;
    if (open === undefined) return undefined;
    const adopted = parsePlanDocument(this.documents.readEditedText(open.handle));
    let session = recordPlanEdit(open.session, adopted.plan);
    const refusals: PlanCommentRefusal[] = [];
    for (const draft of this.documents.readComments(open.handle)) {
      const result = addPlanComment(session, adopted.plan, draft);
      if (result.ok) session = result.session;
      else refusals.push(result.refusal);
    }
    open.plan = adopted.plan;
    open.session = session;
    if (refusals.length > 0) return { refusals };
    return buildPlanRevisionRequest(session, adopted.plan);
  }

  /** Approves the session's current revision as final. */
  approve(): boolean {
    const open = this.open;
    if (open === undefined) return false;
    const result = approvePlanRevision(open.session, open.session.revision);
    if (!result.ok) return false;
    open.session = result.session;
    return true;
  }

  /** Whether the open review's current revision has been approved. */
  isApproved(): boolean {
    return this.open !== undefined && isPlanRevisionApproved(this.open.session);
  }

  /** Closes the review and releases the document. */
  close(): void {
    this.open?.handle.dispose();
    this.open = undefined;
  }
}
