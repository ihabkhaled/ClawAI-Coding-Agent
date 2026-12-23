import * as vscode from 'vscode';

import type { CiWatchEnd, CiWatchTarget } from '../core/ci-watch.types';
import type { CiWatchResult, CiWatchStatus } from './ci-watch-service.types';

export function ciTargetLabel(target: CiWatchTarget): string {
  return target.kind === 'branch' ? target.branch : `#${String(target.number)}`;
}

export function ciStatusText(target: CiWatchTarget, status: CiWatchStatus, limit: number): string {
  const label = ciTargetLabel(target);
  return status.phase === 'waiting'
    ? vscode.l10n.t('CI {0}: waiting for checks', label)
    : vscode.l10n.t('CI {0}: fix run {1} of {2}', label, String(status.attempt), String(limit));
}

export function ciNotReadyText(): string {
  return vscode.l10n.t('Connect to ClawAI and open a trusted folder before watching CI.');
}

function endReason(end: Exclude<CiWatchEnd, 'passed'>): string {
  const reasons: Record<Exclude<CiWatchEnd, 'passed'>, string> = {
    stopped: vscode.l10n.t('You stopped it.'),
    'time-limit': vscode.l10n.t('The time limit was reached.'),
    'attempt-limit': vscode.l10n.t('The checks still fail after the allowed number of fix runs.'),
    'same-failure': vscode.l10n.t('The same failure came back unchanged.'),
    'no-checks': vscode.l10n.t('No finished check was found for this commit.'),
    'no-new-commit': vscode.l10n.t('The fix run pushed no new commit.'),
    'head-moved': vscode.l10n.t('The branch moved to a commit this watch did not create.'),
    'not-checked-out': vscode.l10n.t(
      'The checks failed. To fix them, check out the branch at its latest pushed commit and start again.',
    ),
    'uncommitted-changes': vscode.l10n.t(
      'The checks failed. To fix them, commit or stash your changes and start again.',
    ),
    'guard-changed': vscode.l10n.t(
      'The fix changed CI files, or removed or switched off a test or check. Review that commit yourself.',
    ),
    'not-ready': ciNotReadyText(),
    'not-open': vscode.l10n.t('This pull request is closed or comes from a fork.'),
    errored: vscode.l10n.t(
      'GitHub or git could not be read. Check that the GitHub CLI (gh) is installed and signed in.',
    ),
  };
  return reasons[end];
}

export function ciResultText(target: CiWatchTarget, result: CiWatchResult): string {
  const label = ciTargetLabel(target);
  if (result.end === 'passed') {
    const commit = (result.commit ?? '').slice(0, 9);
    return vscode.l10n.t('CI passed on {0} at commit {1}.', label, commit);
  }
  return vscode.l10n.t('Stopped watching CI on {0}. {1}', label, endReason(result.end));
}
