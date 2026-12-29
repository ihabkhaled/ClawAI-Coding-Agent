import * as vscode from 'vscode';

import { reviewText, runnableText } from '../core/approval-card';

import { askWithFullText } from './runtime-approval-document';

import type { ApprovalBroker, ApprovalEffectSummary } from '../core/approval-broker';
import type { DatabaseStatementClass } from '../core/database-statement-policy';
import type { BrowserNavigationApprovalPort } from './browser-controller-service';
import type { DatabaseProfileMetadata } from './database-profile-vault';

/**
 * The approval dialogs the runtime studio's side-effecting services show.
 *
 * Kept together so every R2–R4 effect the studio can take reads the same way:
 * what it is for, what it touches, and what cannot be taken back.
 */

/** One such dialog around the full text of what is sent, posted, run or committed. */
function askEffect(
  approvals: Pick<ApprovalBroker, 'request'>,
  card: {
    readonly title: string;
    readonly message: string;
    readonly text: string;
    readonly effect: Omit<ApprovalEffectSummary, 'sanitizedPreview'>;
  },
  signal: AbortSignal | undefined,
): Promise<boolean> {
  const { title, message, text, effect } = card;
  return askWithFullText(text, (preview) =>
    approvals.request(
      {
        kind: 'runtimeEffect',
        title,
        message,
        effect: { ...effect, sanitizedPreview: preview },
      },
      signal,
    ),
  );
}

/** The reviewed-diff approval a Git commit needs before it is created. */
export function gitCommitApproval(
  approvals: Pick<ApprovalBroker, 'request'>,
): (diff: string, hash: string, signal?: AbortSignal) => Promise<boolean> {
  return (diff, hash, signal) =>
    askEffect(
      approvals,
      {
        title: vscode.l10n.t('Approve staged Git changes'),
        message: vscode.l10n.t('Review the exact staged diff before creating this commit.'),
        text: reviewText(diff),
        effect: {
          purpose: vscode.l10n.t('Create a reviewed Git commit'),
          target: hash,
          risk: 'R3',
          sideEffects: [vscode.l10n.t('The staged repository state will receive a new commit.')],
          reversibility: 'partially-reversible',
        },
      },
      signal,
    );
}

/** The exact words of a pull request review or merge, shown before either happens. */
export function pullRequestActionApproval(
  approvals: Pick<ApprovalBroker, 'request'>,
): (
  action: 'merge' | 'review',
  preview: string,
  hash: string,
  signal?: AbortSignal,
) => Promise<boolean> {
  return (action, preview, hash, signal) => {
    const merge = action === 'merge';
    const title = merge
      ? vscode.l10n.t('Approve pull request merge')
      : vscode.l10n.t('Approve pull request review');
    return askEffect(
      approvals,
      {
        title,
        message: merge
          ? vscode.l10n.t('Review the pull request and its checks before it is merged.')
          : vscode.l10n.t('Review the exact text before it is posted on the pull request.'),
        text: reviewText(preview),
        effect: {
          purpose: title,
          target: hash,
          risk: 'R3',
          sideEffects: [
            merge
              ? vscode.l10n.t('The pull request is merged into its base branch on the remote.')
              : vscode.l10n.t('The review is posted on the pull request as you.'),
          ],
          reversibility: merge ? 'irreversible' : 'partially-reversible',
        },
      },
      signal,
    );
  };
}

/** The exact title and description a pull request is opened with, shown before it is. */
export function pullRequestApproval(
  approvals: Pick<ApprovalBroker, 'request'>,
): (preview: string, hash: string, signal?: AbortSignal) => Promise<boolean> {
  return (preview, hash, signal) =>
    askEffect(
      approvals,
      {
        title: vscode.l10n.t('Approve pull request'),
        message: vscode.l10n.t(
          'Review the exact title and description before this pull request is opened.',
        ),
        text: reviewText(preview),
        effect: {
          purpose: vscode.l10n.t('Open a pull request'),
          target: hash,
          risk: 'R3',
          sideEffects: [
            vscode.l10n.t(
              'The branch is pushed if needed and a pull request is opened on the remote.',
            ),
          ],
          reversibility: 'partially-reversible',
        },
      },
      signal,
    );
}

/** The approval a database write needs, with the statement; production raises the risk to R4. */
export function databaseWriteApproval(approvals: Pick<ApprovalBroker, 'request'>): (
  profile: DatabaseProfileMetadata,
  classification: DatabaseStatementClass,
  statementHash: string,
  backupAcknowledged: boolean,
  signal: AbortSignal | undefined,
  request: {
    readonly operation: string;
    readonly statement: string;
    /** Present when the statement only reads, but the engine has no read-only mode to prove it. */
    readonly reason?: string;
  },
) => Promise<boolean> {
  return async (profile, classification, statementHash, backupAcknowledged, signal, request) =>
    askEffect(
      approvals,
      {
        title: vscode.l10n.t('Approve database change'),
        message:
          request.reason === undefined
            ? vscode.l10n.t('Review this database effect before execution.')
            : vscode.l10n.t('This database has no read-only mode, so every statement is asked.'),
        text: `${request.operation}\n${runnableText(request.statement)}\n${statementHash}`,
        effect: {
          purpose:
            request.reason === undefined
              ? vscode.l10n.t('Change a database: {0}', classification)
              : vscode.l10n.t('Run a statement on a database with no read-only mode'),
          target: `${profile.label} · ${profile.environment}`,
          risk: profile.environment === 'production' ? 'R4' : 'R3',
          sideEffects: [
            backupAcknowledged
              ? vscode.l10n.t('The agent says a backup exists.')
              : vscode.l10n.t('No backup was confirmed.'),
          ],
          reversibility: 'partially-reversible',
        },
      },
      signal,
    );
}

/** The approval navigating to an origin outside the browser scope needs. */
export function browserOriginApproval(
  approvals: Pick<ApprovalBroker, 'request'>,
): BrowserNavigationApprovalPort {
  return {
    approveOrigin: (origin, signal) =>
      approvals.request(
        {
          kind: 'runtimeEffect',
          title: vscode.l10n.t('Approve browser navigation'),
          message: vscode.l10n.t('This origin is outside the current browser scope.'),
          effect: {
            purpose: vscode.l10n.t('Navigate the isolated browser'),
            target: origin,
            risk: 'R2',
            sideEffects: [vscode.l10n.t('The website may receive the browser request.')],
            reversibility: 'reversible',
          },
        },
        signal,
      ),
  };
}
