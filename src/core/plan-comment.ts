import { randomUUID } from 'node:crypto';

import {
  MAX_PLAN_COMMENT_LENGTH,
  MAX_PLAN_COMMENTS_PER_SESSION,
  MIN_PLAN_COMMENT_LENGTH,
} from './plan-comment.constants';
import { planRevisionHash } from './plan-revision';

import type { ImplementationPlan } from './implementation-plan';
import type {
  PlanApprovalResult,
  PlanComment,
  PlanCommentAnchor,
  PlanCommentDraft,
  PlanCommentRefusal,
  PlanCommentResult,
  PlanCommentSession,
  PlanRevisionRequest,
} from './plan-comment.types';

/** Matches the task heading `renderImplementationPlanMarkdown` writes for each step. */
const TASK_HEADING = /^###\s+([a-z][a-z0-9-]{1,99}):/u;

/** Opens a review round for `plan`: no comments yet, nothing approved. */
export function createPlanCommentSession(plan: ImplementationPlan): PlanCommentSession {
  return { revision: planRevisionHash(plan), comments: [], approvedRevision: null };
}

function validateAnchor(
  plan: ImplementationPlan,
  anchor: PlanCommentAnchor,
): PlanCommentRefusal | undefined {
  if (anchor.kind === 'task') {
    return plan.tasks.some((task) => task.taskId === anchor.taskId) ? undefined : 'unknown-task';
  }
  return anchor.startLine < 0 || anchor.endLine < anchor.startLine
    ? 'invalid-line-range'
    : undefined;
}

/**
 * Accepts one comment into the session, checked against `plan` — the plan
 * whose task ids or rendered line numbers the comment's anchor was read
 * against.
 */
export function addPlanComment(
  session: PlanCommentSession,
  plan: ImplementationPlan,
  draft: PlanCommentDraft,
): PlanCommentResult {
  const text = draft.text.trim();
  if (text.length < MIN_PLAN_COMMENT_LENGTH) return { ok: false, refusal: 'empty' };
  if (text.length > MAX_PLAN_COMMENT_LENGTH) return { ok: false, refusal: 'too-long' };
  if (session.comments.length >= MAX_PLAN_COMMENTS_PER_SESSION) {
    return { ok: false, refusal: 'too-many-comments' };
  }
  const refusal = validateAnchor(plan, draft.anchor);
  if (refusal !== undefined) return { ok: false, refusal };
  const comment: PlanComment = { commentId: randomUUID(), anchor: draft.anchor, text };
  return { ok: true, session: { ...session, comments: [...session.comments, comment] } };
}

/**
 * Binds the session to an edited plan.
 *
 * Comments anchored to a task that no longer exists are dropped — the step
 * they were about is gone, so keeping them would point at nothing. Approval
 * is left untouched: it still names the revision it was granted for, which
 * this call almost always moves away from, so `isPlanRevisionApproved`
 * reports it revoked without any special case here.
 */
export function recordPlanEdit(
  session: PlanCommentSession,
  plan: ImplementationPlan,
): PlanCommentSession {
  const taskIds = new Set(plan.tasks.map((task) => task.taskId));
  const comments = session.comments.filter(
    (comment) => comment.anchor.kind !== 'task' || taskIds.has(comment.anchor.taskId),
  );
  return { ...session, revision: planRevisionHash(plan), comments };
}

/** Whether the session's current plan revision is the one last approved. */
export function isPlanRevisionApproved(session: PlanCommentSession): boolean {
  return session.approvedRevision !== null && session.approvedRevision === session.revision;
}

/**
 * Approves `revision` as final. Refused unless it names the session's
 * current revision — approving a revision nobody is looking at would let a
 * stale click execute a plan the user has since changed.
 */
export function approvePlanRevision(
  session: PlanCommentSession,
  revision: string,
): PlanApprovalResult {
  if (revision !== session.revision) return { ok: false, refusal: 'stale-revision' };
  return { ok: true, session: { ...session, approvedRevision: revision } };
}

/** What the reviewed plan becomes, for the model to read the comments and revise. */
export function buildPlanRevisionRequest(
  session: PlanCommentSession,
  plan: ImplementationPlan,
): PlanRevisionRequest {
  return { revision: session.revision, plan, comments: session.comments };
}

/**
 * Where a comment at `line` of the rendered plan belongs: the step whose
 * heading last precedes it, or that line itself if none does.
 *
 * `renderImplementationPlanMarkdown` headers each task `### <taskId>: <title>`,
 * so the nearest preceding one is the step the line sits inside.
 */
export function locateCommentAnchor(markdown: string, line: number): PlanCommentAnchor {
  const lines = markdown.split('\n');
  for (let index = Math.min(line, lines.length - 1); index >= 0; index -= 1) {
    const taskId = TASK_HEADING.exec(lines[index] ?? '')?.[1];
    if (taskId !== undefined) return { kind: 'task', taskId };
  }
  return { kind: 'line', startLine: line, endLine: line };
}
