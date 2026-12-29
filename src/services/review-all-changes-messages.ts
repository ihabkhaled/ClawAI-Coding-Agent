import * as vscode from 'vscode';

import { plainNotice } from './merge-conflict-messages';

import type { ChangeReview, UndoRefusal, UndoUnit } from '../core/change-order.types';

const MAX_NAMED = 5;

function named(paths: readonly string[]): string {
  const shown = paths.slice(0, MAX_NAMED).map((path) => plainNotice(path));
  const more = paths.length - shown.length;
  return more > 0
    ? vscode.l10n.t('{0} and {1} more', shown.join(', '), String(more))
    : shown.join(', ');
}

/** What the open tab shows, and by name everything it does not. */
export function reviewSummary(review: ChangeReview): string {
  const parts = [vscode.l10n.t('Files changed by ClawAI: {0}.', String(review.units.length))];
  if (review.unopened.length > 0) {
    parts.push(
      vscode.l10n.t(
        'Not opened (binary, very large or too many for one tab): {0}.',
        named(review.unopened),
      ),
    );
  }
  if (review.editedElsewhere.length > 0) {
    parts.push(
      vscode.l10n.t(
        'Also edited outside ClawAI, so undo leaves them alone: {0}.',
        named(review.editedElsewhere),
      ),
    );
  }
  return parts.join(' ');
}

export function refusalLabel(refusal: UndoRefusal): string {
  if (refusal === 'other-run') return vscode.l10n.t('Also changed by another run');
  return refusal === 'no-copy'
    ? vscode.l10n.t('No saved copy to restore')
    : vscode.l10n.t('Also edited outside ClawAI');
}

export function refusalMessage(path: string, refusal: UndoRefusal): string {
  return vscode.l10n.t('Not undone: {0}. {1}.', plainNotice(path), refusalLabel(refusal));
}

/** The question before undoing everything, with the files it will leave alone. */
export function undoAllDetail(units: readonly UndoUnit[]): string {
  const refused = units.filter(({ refusal }) => refusal !== undefined).map(({ path }) => path);
  return refused.length === 0
    ? ''
    : vscode.l10n.t('These files stay as they are: {0}.', named(refused));
}
