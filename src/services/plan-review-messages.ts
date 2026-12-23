import * as vscode from 'vscode';

import type { PlanReviewOutcome } from './plan-comment-service.types';

export interface PlanReviewMessage {
  readonly severity: 'info' | 'warning';
  readonly text: string;
}

const info = (text: string): PlanReviewMessage => ({ severity: 'info', text });
const warning = (text: string): PlanReviewMessage => ({ severity: 'warning', text });

function reviewMessages(): Partial<Record<PlanReviewOutcome, PlanReviewMessage>> {
  return {
    'approval-revoked': warning(
      vscode.l10n.t(
        'You changed an approved plan, so its approval was removed and the work was stopped. Approve the plan again to continue.',
      ),
    ),
    busy: info(vscode.l10n.t('The plan is still being worked on. Try again when it has finished.')),
    'no-conversation': info(vscode.l10n.t('Open the ClawAI conversation that has the plan first.')),
    'no-new-plan': warning(
      vscode.l10n.t(
        'ClawAI did not return a new plan. Your comments are still on the current one.',
      ),
    ),
    'no-plan': info(vscode.l10n.t('This conversation has no answer to review yet.')),
    'no-review': info(vscode.l10n.t('Open a plan for comments first.')),
    'not-locked': warning(
      vscode.l10n.t(
        'ClawAI could not switch to Plan mode, so nothing was sent. Choose the Plan approval mode and try again.',
      ),
    ),
    'nothing-to-send': info(
      vscode.l10n.t('Add a comment or edit a line before you send the plan back.'),
    ),
    opened: info(
      vscode.l10n.t(
        'ClawAI is read-only until you approve this plan. Comment on lines or edit them, then send your comments or approve.',
      ),
    ),
    revised: info(vscode.l10n.t('The plan was revised. Read it again, then comment or approve.')),
    'still-read-only': warning(
      vscode.l10n.t(
        'The plan was not started because ClawAI is still read-only. Choose another approval mode and approve again.',
      ),
    ),
    'unsent-comments': warning(
      vscode.l10n.t('Send or delete your comments before you approve the plan.'),
    ),
    'comment-empty': info(vscode.l10n.t('The comment is empty.')),
    'comment-too-long': warning(vscode.l10n.t('The comment is too long.')),
    'comment-too-many-comments': warning(
      vscode.l10n.t('The plan has as many comments as one round can take. Send them first.'),
    ),
    'comment-invalid-line-range': warning(vscode.l10n.t('That line is no longer in the plan.')),
    'edit-invalid-line': warning(vscode.l10n.t('That line is no longer in the plan.')),
    'edit-multiple-lines': warning(vscode.l10n.t('Edit one line at a time.')),
    'edit-stale-revision': warning(
      vscode.l10n.t('The plan changed in the meantime. Read it again and repeat the step.'),
    ),
    'edit-too-long': warning(vscode.l10n.t('The line is too long.')),
    'plan-empty': info(vscode.l10n.t('This conversation has no answer to review yet.')),
    'plan-too-long': warning(vscode.l10n.t('The plan is too long to review here.')),
  };
}

/** What to tell the user after a step; nothing when the result is already on screen. */
export function planReviewMessage(outcome: PlanReviewOutcome): PlanReviewMessage | undefined {
  return reviewMessages()[outcome];
}
