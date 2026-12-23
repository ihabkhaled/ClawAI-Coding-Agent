import type { PlanComment } from '../core/plan-comment.types';

/** A comment the user just typed, not on the plan until `accept` is called. */
export interface PendingPlanComment {
  readonly comment: PlanComment;
  accept(): void;
}
