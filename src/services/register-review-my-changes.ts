import * as vscode from 'vscode';

import { withFailureNotice } from './command-failure-notice';
import { nothingToReview, reviewCostDetail, reviewResult } from './review-my-changes-wording';

import type { Finding } from '../core/findings';
import type {
  ReviewModelChoice,
  ReviewMyChangesCommandDependencies,
} from './register-review-my-changes.types';
import type {
  PreparedReview,
  ReviewChangeSource,
  ReviewMyChangesResult,
} from './review-my-changes-service.types';

/** `undefined` when the user dismissed the choice. */
async function pickSource(): Promise<ReviewChangeSource | undefined> {
  const uncommitted = vscode.l10n.t('Uncommitted changes');
  const branch = vscode.l10n.t('This branch against its base');
  const picked = await vscode.window.showQuickPick([uncommitted, branch], {
    title: vscode.l10n.t('Review my changes'),
  });
  if (picked === undefined) return undefined;
  return picked === branch ? 'branch' : 'uncommitted';
}

/** `undefined` when the user cancelled; never an empty string. */
async function askBaseBranch(
  dependencies: ReviewMyChangesCommandDependencies,
  rootKey: string,
): Promise<string | undefined> {
  const value = await vscode.window.showInputBox({
    title: vscode.l10n.t('Base branch'),
    prompt: vscode.l10n.t('Review against which base branch?'),
    value: await dependencies.defaultBaseBranch(rootKey),
    validateInput: (input) => {
      const branch = input.trim();
      if (branch.length === 0) return vscode.l10n.t('A base branch is required.');
      return dependencies.isBranchName(branch)
        ? undefined
        : vscode.l10n.t('That is not a branch name.');
    },
  });
  const trimmed = value?.trim();
  return trimmed === undefined || trimmed.length === 0 ? undefined : trimmed;
}

/** Why a review cannot start now, or `undefined` when it can. */
function refusal(dependencies: ReviewMyChangesCommandDependencies): string | undefined {
  if (!dependencies.workspaceTrusted()) {
    return vscode.l10n.t('Reviewing changes needs a trusted workspace.');
  }
  if (dependencies.agentBusy()) {
    return vscode.l10n.t('Wait for the running agent to finish, then review your changes.');
  }
  return undefined;
}

/** Runs one step behind a notification whose Cancel button stops it; `undefined` when cancelled. */
async function cancellable<Result>(
  title: string,
  step: (signal: AbortSignal) => Promise<Result>,
): Promise<Result | undefined> {
  return vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title, cancellable: true },
    async (_progress, token) => {
      const controller = new AbortController();
      const subscription = token.onCancellationRequested(() => {
        controller.abort();
      });
      try {
        const result = await step(controller.signal);
        return controller.signal.aborted ? undefined : result;
      } catch (error: unknown) {
        if (controller.signal.aborted) return undefined;
        throw error;
      } finally {
        subscription.dispose();
      }
    },
  );
}

async function prepareReview(
  dependencies: ReviewMyChangesCommandDependencies,
  rootKey: string,
): Promise<PreparedReview | undefined> {
  const source = await pickSource();
  if (source === undefined) return undefined;
  const baseBranch = source === 'branch' ? await askBaseBranch(dependencies, rootKey) : undefined;
  if (source === 'branch' && baseBranch === undefined) return undefined;
  const reviewGuidanceMarkdown = await dependencies.readReviewGuidance();
  return cancellable(vscode.l10n.t('Reading your changes…'), (signal) =>
    dependencies.service.prepare(
      {
        rootKey,
        runId: dependencies.newRunId(),
        epochs: dependencies.currentEpochs(),
        source,
        ...(baseBranch === undefined ? {} : { baseBranch }),
        ...(reviewGuidanceMarkdown === undefined ? {} : { reviewGuidanceMarkdown }),
      },
      signal,
    ),
  );
}

async function runReviewers(
  dependencies: ReviewMyChangesCommandDependencies,
  rootKey: string,
  prepared: PreparedReview,
  { model, routingMode }: ReviewModelChoice,
): Promise<ReviewMyChangesResult | undefined> {
  return cancellable(vscode.l10n.t('Reviewing your changes…'), (signal) =>
    dependencies.service.run(
      prepared,
      {
        rootKey,
        runId: dependencies.newRunId(),
        epochs: dependencies.currentEpochs(),
        ...(model === undefined ? {} : { model }),
        ...(routingMode === undefined ? {} : { routingMode }),
      },
      signal,
    ),
  );
}

async function showResult(
  dependencies: ReviewMyChangesCommandDependencies,
  result: ReviewMyChangesResult,
): Promise<void> {
  dependencies.withdraw(result.rejected);
  for (const { taskId, reason } of result.incomplete) {
    dependencies.logError(`Review: ${taskId} did not finish: ${reason}`);
  }
  if (result.findings.length > 0) {
    await vscode.commands.executeCommand('workbench.actions.view.problems');
  }
  const message = reviewResult(result);
  await (result.incomplete.length > 0
    ? vscode.window.showWarningMessage(message)
    : vscode.window.showInformationMessage(message));
}

async function reviewMyChanges(dependencies: ReviewMyChangesCommandDependencies): Promise<void> {
  const refused = refusal(dependencies);
  if (refused !== undefined) {
    await vscode.window.showWarningMessage(refused);
    return;
  }
  const rootKey = dependencies.currentRootKey();
  if (rootKey === undefined) {
    await vscode.window.showWarningMessage(
      vscode.l10n.t('Open a workspace folder before reviewing changes.'),
    );
    return;
  }
  const prepared = await prepareReview(dependencies, rootKey);
  if (prepared === undefined) return;
  if (prepared.emptyReason !== undefined) {
    await vscode.window.showInformationMessage(nothingToReview(prepared.preview));
    return;
  }
  const choice = dependencies.modelChoice();
  const proceed = vscode.l10n.t('Review');
  const answer = await vscode.window.showWarningMessage(
    vscode.l10n.t('Run this review?'),
    { modal: true, detail: reviewCostDetail(prepared, choice) },
    proceed,
  );
  if (answer !== proceed) return;
  // The confirmation can stay open for minutes; the answer may have changed.
  const refusedNow = refusal(dependencies);
  if (refusedNow !== undefined) {
    await vscode.window.showWarningMessage(refusedNow);
    return;
  }
  const result = await runReviewers(dependencies, rootKey, prepared, choice);
  if (result === undefined) {
    await vscode.window.showInformationMessage(vscode.l10n.t('The review was cancelled.'));
    return;
  }
  await showResult(dependencies, result);
}

/** One review at a time, and a failure is told to the user instead of vanishing. */
function guardedReview(dependencies: ReviewMyChangesCommandDependencies): () => Promise<void> {
  let running = false;
  return async () => {
    if (running) {
      await vscode.window.showInformationMessage(vscode.l10n.t('A review is already running.'));
      return;
    }
    running = true;
    try {
      await withFailureNotice(() => reviewMyChanges(dependencies));
    } finally {
      running = false;
    }
  };
}

/** Runs `act` on the finding a quick fix named; any other argument does nothing. */
async function onFinding(
  dependencies: ReviewMyChangesCommandDependencies,
  findingKey: unknown,
  act: (finding: Finding) => Promise<void>,
): Promise<void> {
  const finding = typeof findingKey === 'string' ? dependencies.findFinding(findingKey) : undefined;
  if (finding === undefined) {
    await vscode.window.showInformationMessage(
      vscode.l10n.t('That finding is no longer in the Problems panel.'),
    );
    return;
  }
  await withFailureNotice(() => act(finding));
}

/** Reviews uncommitted changes, or the branch against a chosen base, with read-only reviewers. */
export function registerReviewMyChangesCommands(
  dependencies: ReviewMyChangesCommandDependencies,
): vscode.Disposable[] {
  const { service } = dependencies;
  return [
    vscode.commands.registerCommand('clawAI.reviewMyChanges', guardedReview(dependencies)),
    vscode.commands.registerCommand('clawAI.clearReviewFindings', () => {
      service.clear();
    }),
    vscode.commands.registerCommand('clawAI.dismissReviewFinding', (key: unknown) =>
      onFinding(dependencies, key, (finding) => {
        service.dismiss(finding);
        return Promise.resolve();
      }),
    ),
    vscode.commands.registerCommand('clawAI.fixReviewFinding', (key: unknown) =>
      onFinding(dependencies, key, (finding) => service.sendToFix(finding)),
    ),
  ];
}
