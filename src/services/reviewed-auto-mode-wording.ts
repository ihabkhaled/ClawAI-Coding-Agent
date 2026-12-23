import * as vscode from 'vscode';

import type { AutoReviewAskCause, AutoReviewRecord } from '../core/auto-review.types';

/** Text from a call or a model, with nothing the editor would draw as an icon. */
function plain(value: string): string {
  return value.replaceAll('$(', '$ (').replaceAll(/\s+/gu, ' ').trim();
}

/** What was decided and by whom: the person, or the reviewer. */
export function decisionText(record: AutoReviewRecord): string {
  const action = plain(record.target === '' ? record.tool : `${record.tool}: ${record.target}`);
  if (record.decidedBy === 'user') {
    return record.decision === 'approved'
      ? vscode.l10n.t('Approved by you: {0}', action)
      : vscode.l10n.t('Refused by you: {0}', action);
  }
  if (record.decision === 'approved') return vscode.l10n.t('Approved by the reviewer: {0}', action);
  if (record.decision === 'blocked') return vscode.l10n.t('Blocked by the reviewer: {0}', action);
  return vscode.l10n.t('The reviewer left this to you: {0}', action);
}

function causeText(cause: AutoReviewAskCause | undefined): string | undefined {
  switch (cause) {
    case 'timeout':
      return vscode.l10n.t('The reviewer did not answer in time.');
    case 'error':
      return vscode.l10n.t('The reviewer could not be reached.');
    case 'unparseable':
      return vscode.l10n.t('The reviewer gave no clear answer.');
    case 'unsure':
      return vscode.l10n.t('The reviewer was not sure.');
    case 'paused':
      return vscode.l10n.t('The reviewer blocked several actions, so you are asked again.');
    case 'daily-limit':
      return vscode.l10n.t('Today’s limit of reviewer questions is used up, so you are asked.');
    case 'blocked-before':
      return vscode.l10n.t('The reviewer blocked this action before.');
    default:
      return undefined;
  }
}

/** The cause in the user's language, then the reviewer's own words as plain text. */
export function decisionDetail(record: AutoReviewRecord): string {
  return [causeText(record.cause), record.reason === undefined ? undefined : plain(record.reason)]
    .filter((part) => part !== undefined)
    .join(' ');
}
