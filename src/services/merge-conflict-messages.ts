import * as vscode from 'vscode';

import { neutralizeHiddenCharacters } from '../core/external-text';

import type {
  MergeConflictFileProposal,
  MergeConflictFileRefusal,
  MergeConflictRefusalReason,
} from './merge-conflict-service.types';

const MAX_LISTED = 10;
const MAX_TEXT_CHARACTERS = 200;

/**
 * File names and model text on one plain line. VS Code turns `[text](target)`
 * in a notification into a link, so that pair is split.
 */
export function plainNotice(text: string): string {
  return neutralizeHiddenCharacters(text)
    .text.replace(/\s+/gu, ' ')
    .replaceAll('](', '] (')
    .slice(0, MAX_TEXT_CHARACTERS);
}

function listed(lines: readonly string[], separator: string): string {
  const shown = lines.slice(0, MAX_LISTED);
  return [...shown, ...(lines.length > shown.length ? ['…'] : [])].join(separator);
}

function reasonLabels(): Readonly<Record<MergeConflictRefusalReason, string>> {
  const brokenMarkers = vscode.l10n.t('conflict markers are broken');
  return {
    binary: vscode.l10n.t('not a text file'),
    'too-large': vscode.l10n.t('too large'),
    'unterminated-marker': brokenMarkers,
    'nested-marker': brokenMarkers,
    'orphan-marker': brokenMarkers,
    'no-conflicts': vscode.l10n.t('no conflict markers in the file'),
    sensitive: vscode.l10n.t('may hold a secret'),
    'hidden-text': vscode.l10n.t('holds invisible characters'),
    'missing-resolution': vscode.l10n.t('no usable answer from the model'),
    excluded: vscode.l10n.t('excluded from context'),
    unreadable: vscode.l10n.t('could not be read'),
    changed: vscode.l10n.t('changed in the meantime'),
    limit: vscode.l10n.t('over the limit for one run'),
  };
}

export function manualResolutionMessage(refusals: readonly MergeConflictFileRefusal[]): string {
  const labels = reasonLabels();
  const paths = refusals.map((file) => `${plainNotice(file.filePath)} (${labels[file.reason]})`);
  return vscode.l10n.t(
    '{0} file(s) need a manual resolution: {1}',
    String(refusals.length),
    listed(paths, ', '),
  );
}

/** One line per conflict: where it is and why the model resolved it that way. */
export function proposalDetails(files: readonly MergeConflictFileProposal[]): string {
  const lines = files.flatMap((file) => [
    ...file.proposals.map((proposal, index) => {
      const where = `${plainNotice(file.filePath)}:${String(file.hunks[index]?.startLine ?? 1)}`;
      const line = `${where} - ${plainNotice(proposal.reason)}`;
      return proposal.confidence === 'low'
        ? `${line} (${vscode.l10n.t('low confidence, check this one')})`
        : line;
    }),
    ...(file.unresolvedHunks === undefined
      ? []
      : [
          vscode.l10n.t(
            '{0}: {1} conflict(s) got no answer and keep their markers for you to resolve',
            plainNotice(file.filePath),
            String(file.unresolvedHunks),
          ),
        ]),
  ]);
  return listed(lines, '\n');
}
