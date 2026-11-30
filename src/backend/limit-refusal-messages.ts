import * as vscode from 'vscode';

import { limitRefusal } from '../core/limit-refusal';

import type { LimitReason } from '../core/limit-refusal.types';

/**
 * The translated sentence per reason. Written as literals so the localization
 * build can find every one of them.
 */
const MESSAGES: Readonly<Record<LimitReason, (code: string) => string>> = {
  'daily-tokens': (code) =>
    vscode.l10n.t(
      'You have used today’s tokens ({0}). The allowance resets at midnight UTC; upgrade your plan to continue now.',
      code,
    ),
  'weekly-tokens': (code) =>
    vscode.l10n.t(
      'You have used this week’s tokens ({0}). The allowance resets next week; upgrade your plan to continue now.',
      code,
    ),
  'monthly-tokens': (code) =>
    vscode.l10n.t(
      'You have used this month’s tokens ({0}). The allowance resets next month; upgrade your plan to continue now.',
      code,
    ),
  'period-tokens': (code) =>
    vscode.l10n.t(
      'You have used the tokens of this billing period ({0}). Wait for the next period or upgrade your plan to continue.',
      code,
    ),
  'daily-messages': (code) =>
    vscode.l10n.t(
      'You have sent as many messages as your plan allows today ({0}). The limit resets at midnight UTC; upgrade your plan to continue now.',
      code,
    ),
  'daily-chats': (code) =>
    vscode.l10n.t(
      'You have started as many chats as your plan allows today ({0}). The limit resets at midnight UTC; upgrade your plan to continue now.',
      code,
    ),
  'trial-ended': (code) =>
    vscode.l10n.t('Your free trial has ended ({0}). Upgrade your plan to continue.', code),
  'plan-request-size': (code) =>
    vscode.l10n.t(
      'This request is larger than your plan allows for one call ({0}). Shorten it, choose a cheaper model or upgrade your plan.',
      code,
    ),
  'plan-limit': (code) =>
    vscode.l10n.t(
      'Your ClawAI plan limit is reached ({0}). Wait for it to reset or upgrade the plan to continue. Another model does not help.',
      code,
    ),
  'credit-empty': (code) =>
    vscode.l10n.t('Your ClawAI credit is used up ({0}). Top up the credit to continue.', code),
  'credit-prompt': (code) =>
    vscode.l10n.t(
      'This request costs more than your remaining credit ({0}). Add credit, shorten the conversation or use an included or local model.',
      code,
    ),
  'credit-compare': (code) =>
    vscode.l10n.t(
      'There is not enough credit to run every model in this comparison ({0}). Add credit or compare fewer models.',
      code,
    ),
  'free-requests': (code) =>
    vscode.l10n.t(
      'This month’s free requests to credit models are used up ({0}). Add credit or upgrade your plan, or choose an included model.',
      code,
    ),
  'free-model': (code) =>
    vscode.l10n.t(
      'Your free requests do not cover this model ({0}). Choose a cheaper or included model, add credit or upgrade your plan.',
      code,
    ),
  'spend-cap': (code) =>
    vscode.l10n.t(
      'The spending limit of this job is lower than this step costs ({0}). Raise the limit in the ClawAI web app.',
      code,
    ),
  'model-unpriced': (code) =>
    vscode.l10n.t(
      'This model has no published price yet, so it cannot be used ({0}). Choose another model.',
      code,
    ),
  'pricing-unavailable': (code) =>
    vscode.l10n.t(
      'Credit checks are temporarily unavailable, so paid models are paused ({0}). Nothing was charged. Try again shortly or use a local model.',
      code,
    ),
};

/** The translated limit message for a platform code, or `undefined` when it is not a limit. */
export function limitRefusalMessage(code: string | undefined): string | undefined {
  const refusal = limitRefusal(code);
  return refusal === undefined ? undefined : MESSAGES[refusal.reason](refusal.code);
}
