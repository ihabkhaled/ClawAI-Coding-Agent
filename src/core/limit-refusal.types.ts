import type { LimitKind } from './retry-classifier.types';

/** What ran out, or why the request cannot be billed. One sentence each. */
export type LimitReason =
  | 'daily-tokens'
  | 'weekly-tokens'
  | 'monthly-tokens'
  | 'period-tokens'
  | 'daily-messages'
  | 'daily-chats'
  | 'trial-ended'
  | 'plan-request-size'
  | 'plan-limit'
  | 'credit-empty'
  | 'credit-prompt'
  | 'credit-compare'
  | 'free-requests'
  | 'free-model'
  | 'spend-cap'
  | 'model-unpriced'
  | 'pricing-unavailable';

/** What the person can buy to clear it; `none` when buying changes nothing. */
export type LimitAction = 'upgrade' | 'top-up' | 'upgrade-or-top-up' | 'none';

export interface LimitRefusalProfile {
  /** `credit`: another model may still answer. `plan`: the account's own allowance. */
  readonly kind: LimitKind;
  readonly action: LimitAction;
  /** True when no model of this account can answer until the allowance returns. */
  readonly accountWide: boolean;
  /** The English sentence the headless client prints; `{code}` is replaced. */
  readonly sentence: string;
}

export interface LimitRefusal extends LimitRefusalProfile {
  readonly code: string;
  readonly reason: LimitReason;
}
