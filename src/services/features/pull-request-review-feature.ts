import { randomUUID } from 'node:crypto';

import * as vscode from 'vscode';
import { z } from 'zod';

import { composePullRequestComment } from '../../core/pull-request-review';
import {
  PULL_REQUEST_REVIEW_INTERVAL_MINUTES,
  PULL_REQUEST_REVIEW_POLICY,
} from '../../core/pull-request-review.constants';
import { workspaceFolderKey } from '../../core/workspace-scope';
import { nodeTimers } from '../../infrastructure/schedule-store';
import { editorPrivateGuard } from '../../infrastructure/vscode-private-files';
import { DailyAllowance } from '../daily-allowance';
import { userSetting } from '../feature-settings';
import { offerTurnOn } from '../feature-turn-on';
import { PullRequestActionsService } from '../pull-request-actions-service';
import { runPullRequestCommand } from '../pull-request-command';
import { ghRunner } from '../pull-request-gh-runner';
import { PullRequestReviewService } from '../pull-request-review-service';

import type { PullRequestCandidate } from '../../core/pull-request-review.types';
import type { FeatureHost, RegisterFeature } from '../feature-host.types';
import type {
  PullRequestReviewOutcome,
  PullRequestReviewRefusal,
  PullRequestReviewSettings,
  PullRequestReviewWorkspace,
} from '../pull-request-review-service.types';

const SECTION = 'pullRequestReview';
const COMMAND = 'clawAI.reviewPullRequests';
const RECORDS_KEY = 'clawAI.pullRequestReview.records.v1';
const AUTOMATIC_USAGE_KEY = 'clawAI.pullRequestReview.automaticToday';

/** How many reviews may start by themselves in a day; the user's own setting, never a repository's. */
function dailyAutomaticLimit(): number {
  return userSetting(
    'pullRequestReview.maxAutomaticPerDay',
    z.number().int().min(1).max(200),
    PULL_REQUEST_REVIEW_POLICY.maxAutomaticReviews,
  );
}

type Reviewed = Extract<PullRequestReviewOutcome, { reviewed: true }>;

function readSettings(): PullRequestReviewSettings {
  const { min, max, fallback } = PULL_REQUEST_REVIEW_INTERVAL_MINUTES;
  const minutes = z.number().min(min).max(max);
  return {
    enabled: userSetting('pullRequestReview.enabled', z.boolean(), false),
    autoStart: userSetting('pullRequestReview.autoStart', z.boolean(), false),
    intervalMs: userSetting('pullRequestReview.intervalMinutes', minutes, fallback) * 60_000,
  };
}

function watchedWorkspace(host: FeatureHost): PullRequestReviewWorkspace | undefined {
  if (!vscode.workspace.isTrusted || !host.state.snapshot.connected) return undefined;
  // Read without choosing: `selectedFolder()` would pin the folder, and a background check must not.
  const key = host.workspaceScope.snapshot().selectedFolderKey;
  const path = vscode.workspace.workspaceFolders?.find(
    (folder) => workspaceFolderKey(folder.uri.toString()) === key,
  )?.uri.fsPath;
  return path === undefined || key === undefined ? undefined : { key, path };
}

function refusalText(reason: PullRequestReviewRefusal): string {
  switch (reason) {
    case 'already-reviewed':
      return vscode.l10n.t('this commit was already reviewed.');
    case 'busy':
      return vscode.l10n.t('another review is still running.');
    case 'changed':
      return vscode.l10n.t('it was closed or changed while it was read. Try again.');
    case 'nothing-readable':
      return vscode.l10n.t('it has no changed lines that can be reviewed, or it is too large.');
    case 'stopped':
      return vscode.l10n.t('the review was stopped.');
    case 'unreadable-answer':
      return vscode.l10n.t('the answer of the model could not be read.');
    case 'failed':
      return vscode.l10n.t('GitHub or the model could not be reached.');
  }
}

/** Shows the exact words and posts them only after a yes. The verdict is always a plain comment. */
async function postComment(host: FeatureHost, outcome: Reviewed): Promise<void> {
  const { candidate, workspace, findings } = outcome;
  const number = String(candidate.number);
  const body = composePullRequestComment(findings, {
    heading: vscode.l10n.t(
      'ClawAI reviewed commit {0} automatically. Check each point before acting on it.',
      candidate.commit.slice(0, 12),
    ),
    fix: (remediation) => vscode.l10n.t('Suggested fix: {0}', remediation),
    more: (count) => vscode.l10n.t('Findings not listed here: {0}.', String(count)),
  });
  const actions = new PullRequestActionsService({
    files: { workspaceRootUri: () => ({ fsPath: workspace.path }) },
    checks: (key, pull, signal) => host.studio.pullRequests.service.checks(key, pull, signal),
    run: runPullRequestCommand,
    approve: async (_action, preview) => {
      const post = vscode.l10n.t('Post comment');
      const choice = await vscode.window.showWarningMessage(
        vscode.l10n.t('Post this comment on pull request #{0} as you?', number),
        { modal: true, detail: preview },
        post,
      );
      return choice === post;
    },
  });
  const result = await actions.review(workspace.key, {
    number: candidate.number,
    event: 'comment',
    body,
  });
  if (result.reviewed) {
    void vscode.window.showInformationMessage(
      vscode.l10n.t('The comment was posted on pull request #{0}.', number),
    );
  } else if (result.reason !== 'not-approved') {
    void vscode.window.showErrorMessage(
      vscode.l10n.t('The comment was not posted: {0}', result.detail),
    );
  }
}

async function showOutcome(host: FeatureHost, outcome: PullRequestReviewOutcome): Promise<void> {
  const number = String(outcome.candidate.number);
  if (!outcome.reviewed) {
    void vscode.window.showWarningMessage(
      vscode.l10n.t('Pull request #{0} was not reviewed: {1}', number, refusalText(outcome.reason)),
    );
    return;
  }
  const message = vscode.l10n.t(
    'Pull request #{0} reviewed. Findings: {1}. Dropped because they did not match the diff: {2}. Files not fully read: {3}.',
    number,
    String(outcome.findings.length),
    String(outcome.dropped),
    String(outcome.omitted),
  );
  const show = vscode.l10n.t('Show findings');
  const post = vscode.l10n.t('Post to GitHub…');
  const actions = outcome.findings.length === 0 ? [] : [show, post];
  const choice = await vscode.window.showInformationMessage(message, ...actions);
  if (choice === show) await vscode.commands.executeCommand('clawAI.findings.focus');
  if (choice === post) await postComment(host, outcome);
}

async function pick(
  candidates: readonly PullRequestCandidate[],
): Promise<PullRequestCandidate | undefined> {
  const choice = await vscode.window.showQuickPick(
    candidates.map((candidate) => ({
      label: `#${String(candidate.number)} ${candidate.title}`,
      description: candidate.commit.slice(0, 12),
      candidate,
    })),
    { placeHolder: vscode.l10n.t('Choose a pull request to review') },
  );
  return choice?.candidate;
}

function offerText(candidates: readonly PullRequestCandidate[]): string {
  const [only] = candidates;
  if (only !== undefined && candidates.length === 1) {
    return vscode.l10n.t(
      'Pull request #{0} is waiting for your review: {1}',
      String(only.number),
      only.title,
    );
  }
  return vscode.l10n.t('Pull requests waiting for your review: {0}.', String(candidates.length));
}

/**
 * Automatic pull request review: off by default, from the user's own settings.
 *
 * Nothing here can approve, merge or run code from a pull request. The only
 * write is a plain comment, and only after the person read its exact words.
 */
export const registerPullRequestReview: RegisterFeature = (host) => {
  const fail = (error: unknown): void => {
    host.logger.error(`Pull request review: ${String(error)}`);
  };

  const run = async (candidate: PullRequestCandidate): Promise<void> => {
    const outcome = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        cancellable: true,
        title: vscode.l10n.t('Reviewing pull request #{0}', String(candidate.number)),
      },
      async (_progress, token) => {
        const controller = new AbortController();
        const subscription = token.onCancellationRequested(() => {
          controller.abort();
        });
        try {
          return await service.review(candidate, controller.signal);
        } finally {
          subscription.dispose();
        }
      },
    );
    await showOutcome(host, outcome);
  };

  const chooseAndRun = async (candidates: readonly PullRequestCandidate[]): Promise<void> => {
    const candidate = candidates.length === 1 ? candidates[0] : await pick(candidates);
    if (candidate !== undefined) await run(candidate);
  };

  const offer = async (candidates: readonly PullRequestCandidate[]): Promise<void> => {
    const review = vscode.l10n.t('Review');
    const choice = await vscode.window.showInformationMessage(offerText(candidates), review);
    if (choice === review) await chooseAndRun(candidates);
  };

  const service = new PullRequestReviewService({
    workspace: () => watchedWorkspace(host),
    settings: readSettings,
    epoch: () => {
      const { account, workspace } = host.studio.epochs;
      return `${String(account)}:${String(workspace)}`;
    },
    gh: ghRunner(runPullRequestCommand, true),
    isExcluded: (workspace) => {
      // A folder whose lists cannot be read sends nothing: every file counts as private.
      try {
        const guard = editorPrivateGuard(vscode.Uri.file(workspace.path));
        return (path) => guard.exclusionOf(path) !== undefined;
      } catch {
        return () => true;
      }
    },
    models: host.models,
    findings: host.studio.stores.findings,
    records: {
      read: () => host.context.workspaceState.get<unknown>(RECORDS_KEY),
      write: (records) => host.context.workspaceState.update(RECORDS_KEY, records),
    },
    automaticAllowance: new DailyAllowance(
      host.context.globalState,
      AUTOMATIC_USAGE_KEY,
      dailyAutomaticLimit,
    ),
    timers: nodeTimers,
    nonce: () => `PULL-REQUEST-${randomUUID()}`,
    log: (message) => {
      host.logger.error(message);
    },
    notify: {
      offer: (candidates) => {
        offer(candidates).catch(fail);
      },
      finished: (outcome) => {
        showOutcome(host, outcome).catch(fail);
      },
      stopped: () => {
        void vscode.window.showWarningMessage(
          vscode.l10n.t(
            'ClawAI stopped checking for pull requests after repeated errors. Sign in with "gh auth login", then run "Review Pull Requests".',
          ),
        );
      },
    },
  });

  const command = async (): Promise<void> => {
    if (
      !readSettings().enabled &&
      !(await offerTurnOn({
        setting: `${SECTION}.enabled`,
        message: vscode.l10n.t('Pull request review is off. Turn it on?'),
        detail: vscode.l10n.t(
          'ClawAI checks pull requests that wait for your review. Each one is one question to your model, so it uses your plan allowance, and the changed lines of the pull request are sent to the model. It never posts a comment without asking.',
        ),
      }))
    ) {
      return;
    }
    if (watchedWorkspace(host) === undefined) {
      void vscode.window.showInformationMessage(
        vscode.l10n.t('Sign in to ClawAI and open a trusted folder to review its pull requests.'),
      );
      return;
    }
    const waiting = await service.waiting();
    // The check worked, so a watch that gave up earlier is worth starting again.
    service.resume();
    if (waiting.length === 0) {
      void vscode.window.showInformationMessage(
        vscode.l10n.t('No pull request is waiting for your review.'),
      );
      return;
    }
    const candidate = await pick(waiting);
    if (candidate !== undefined) await run(candidate);
  };

  service.start();
  return [
    {
      dispose: () => {
        service.stop();
      },
    },
    vscode.commands.registerCommand(COMMAND, async () => {
      try {
        await command();
      } catch (error: unknown) {
        fail(error);
        void vscode.window.showErrorMessage(
          vscode.l10n.t(
            'The pull requests could not be listed. Check that "gh" is installed and signed in.',
          ),
        );
      }
    }),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration(`clawAI.${SECTION}`)) service.start();
    }),
  ];
};
