import type { LimitReason, LimitRefusalProfile } from './limit-refusal.types';

/**
 * What each refusal means. The wording follows the web chat's limit notices; an
 * outage or a catalog gap of ours never offers a purchase.
 */
export const LIMIT_REFUSAL_PROFILES: Readonly<Record<LimitReason, LimitRefusalProfile>> = {
  'daily-tokens': {
    kind: 'plan',
    action: 'upgrade',
    accountWide: true,
    sentence:
      'You have used today’s tokens ({code}). The allowance resets at midnight UTC; upgrade the plan to continue now. Another model does not help.',
  },
  'weekly-tokens': {
    kind: 'plan',
    action: 'upgrade',
    accountWide: true,
    sentence:
      'You have used this week’s tokens ({code}). The allowance resets next week; upgrade the plan to continue now. Another model does not help.',
  },
  'monthly-tokens': {
    kind: 'plan',
    action: 'upgrade',
    accountWide: true,
    sentence:
      'You have used this month’s tokens ({code}). The allowance resets next month; upgrade the plan to continue now. Another model does not help.',
  },
  'period-tokens': {
    kind: 'plan',
    action: 'upgrade',
    accountWide: true,
    sentence:
      'You have used the tokens of this billing period ({code}). Wait for the next period or upgrade the plan to continue.',
  },
  'daily-messages': {
    kind: 'plan',
    action: 'upgrade',
    accountWide: true,
    sentence:
      'You have sent as many messages as your plan allows today ({code}). It resets at midnight UTC; upgrade the plan to continue now.',
  },
  'daily-chats': {
    kind: 'plan',
    action: 'upgrade',
    accountWide: true,
    sentence:
      'The daily chat limit of your ClawAI plan is used up ({code}). It resets at the daily reset; upgrade the plan to continue now. Another model does not help.',
  },
  'trial-ended': {
    kind: 'plan',
    action: 'upgrade',
    accountWide: true,
    sentence: 'Your free trial has ended ({code}). Upgrade the plan to continue.',
  },
  'plan-request-size': {
    kind: 'plan',
    action: 'upgrade',
    accountWide: false,
    sentence:
      'This request is larger than your plan allows for one call ({code}). Shorten it, choose a cheaper model or upgrade the plan.',
  },
  'plan-limit': {
    kind: 'plan',
    action: 'upgrade',
    accountWide: false,
    sentence:
      'Your ClawAI plan limit is reached ({code}). Wait for it to reset or upgrade the plan to continue. Another model does not help.',
  },
  'credit-empty': {
    kind: 'credit',
    action: 'top-up',
    accountWide: false,
    sentence: 'Your ClawAI credit is used up ({code}). Top up the credit to continue.',
  },
  'credit-prompt': {
    kind: 'credit',
    action: 'top-up',
    accountWide: false,
    sentence:
      'This request costs more than your remaining credit ({code}). Top up the credit, shorten the conversation or use an included or local model.',
  },
  'credit-compare': {
    kind: 'credit',
    action: 'top-up',
    accountWide: false,
    sentence:
      'There is not enough credit to run every model of this comparison ({code}). Top up the credit or compare fewer models.',
  },
  'free-requests': {
    kind: 'credit',
    action: 'upgrade-or-top-up',
    accountWide: false,
    sentence:
      'This month’s free requests to credit models are used up ({code}). Top up the credit or upgrade the plan, or choose an included model.',
  },
  'free-model': {
    kind: 'credit',
    action: 'upgrade-or-top-up',
    accountWide: false,
    sentence:
      'Your free requests do not cover this model ({code}). Choose a cheaper or included model, top up the credit or upgrade the plan.',
  },
  'spend-cap': {
    kind: 'credit',
    action: 'none',
    accountWide: false,
    sentence:
      'The spend limit of this job is lower than this step costs ({code}). Raise the limit in the ClawAI web app.',
  },
  'model-unpriced': {
    kind: 'credit',
    action: 'none',
    accountWide: false,
    sentence:
      'This model has no published price yet, so it cannot be used ({code}). Choose another model.',
  },
  'pricing-unavailable': {
    kind: 'credit',
    action: 'none',
    accountWide: false,
    sentence:
      'Credit checks are temporarily unavailable, so paid models are paused ({code}). Nothing was charged. Try again shortly or use a local model.',
  },
};

/** The platform codes with a sentence of their own. */
export const LIMIT_REASON_BY_CODE: Readonly<Record<string, LimitReason>> = {
  QUOTA_DAILY_EXCEEDED: 'daily-tokens',
  QUOTA_WEEKLY_EXCEEDED: 'weekly-tokens',
  QUOTA_MONTHLY_EXCEEDED: 'monthly-tokens',
  QUOTA_BILLING_PERIOD_EXCEEDED: 'period-tokens',
  PLAN_DAILY_MESSAGE_LIMIT_EXCEEDED: 'daily-messages',
  PLAN_DAILY_CHAT_LIMIT_EXCEEDED: 'daily-chats',
  PLAN_TRIAL_EXPIRED: 'trial-ended',
  FEATURE_TRIAL_EXHAUSTED: 'plan-limit',
  PROVIDER_COST_BUDGET_EXCEEDED: 'plan-limit',
  PLAN_CALL_LIMIT_EXCEEDED: 'plan-request-size',
  PAYG_CREDIT_EXHAUSTED: 'credit-empty',
  PAYG_INSUFFICIENT_CREDIT: 'credit-empty',
  INSUFFICIENT_CREDIT: 'credit-empty',
  CREDIT_EXHAUSTED: 'credit-empty',
  PAYG_PROMPT_TOO_EXPENSIVE: 'credit-prompt',
  PAYG_COMPARE_CREDIT_INSUFFICIENT: 'credit-compare',
  PAYG_FREE_ALLOWANCE_EXHAUSTED: 'free-requests',
  FREE_ALLOWANCE_EXHAUSTED: 'free-requests',
  PAYG_MODEL_NOT_IN_FREE_ALLOWANCE: 'free-model',
  PAYG_CAP_TOO_LOW: 'spend-cap',
  PAYG_MODEL_UNPRICED: 'model-unpriced',
  PAYG_PRICING_UNAVAILABLE: 'pricing-unavailable',
};

/** The runtime's own admission refusal is a token window, so it is account wide. */
export const RUNTIME_QUOTA_CODE = 'RUNTIME_QUOTA_EXCEEDED';

/**
 * Codes no other model can answer, although their reason does not say so for every code it covers: the
 * runtime's token window, and the plan's monthly usage limit.
 */
export const ACCOUNT_WIDE_CODES: readonly string[] = [
  RUNTIME_QUOTA_CODE,
  'PROVIDER_COST_BUDGET_EXCEEDED',
];

/** Plan limits that have no sentence of their own. */
export const GENERIC_PLAN_LIMIT_PATTERN =
  /^(?:PLAN_[A-Z_]*LIMIT_EXCEEDED|FEATURE_LIMIT_EXCEEDED|QUOTA_EXCEEDED)$/u;

/** The statuses a limit refusal arrives with: credit (402), an ended trial (403), a quota (429). */
export const LIMIT_REFUSAL_STATUSES: readonly number[] = [402, 403, 429];
