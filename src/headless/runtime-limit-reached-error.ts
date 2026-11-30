import { describeLimitRefusal } from '../core/limit-refusal';

import type { LimitKind } from '../core/retry-classifier.types';

/**
 * ClawAI refused because the account's own allowance is used up, not because a
 * model is busy.
 *
 * Waiting or choosing another model cannot help, so the call fails at once with
 * a sentence that says what happened and what does. The refusal is in `cause`.
 */
export class RuntimeLimitReachedError extends Error {
  constructor(
    readonly kind: LimitKind,
    readonly code: string,
    cause: unknown,
  ) {
    super(describeLimitRefusal(code), { cause });
    this.name = 'RuntimeLimitReachedError';
  }
}
