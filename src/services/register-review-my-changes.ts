import * as vscode from 'vscode';

import type { ReviewMyChangesCommandDependencies } from './register-review-my-changes.types';
import type { ReviewCostPreview } from './review-my-changes-service.types';

const COMMAND_ID = 'clawAI.reviewMyChanges';

/** `undefined` when the user dismissed the choice. */
async function pickSource(): Promise<'uncommitted' | 'branch' | undefined> {
  const uncommitted = vscode.l10n.t('Uncommitted changes');
  const branch = vscode.l10n.t('This branch against its base');
  const picked = await vscode.window.showQuickPick([uncommitted, branch], {
    title: vscode.l10n.t('Review my changes'),
  });
  if (picked === undefined) return undefined;
  return picked === branch ? 'branch' : 'uncommitted';
}

/** `undefined` when the user cancelled; never an empty string. */
async function askBaseBranch(): Promise<string | undefined> {
  const value = await vscode.window.showInputBox({
    title: vscode.l10n.t('Base branch'),
    prompt: vscode.l10n.t('Review against which base branch?'),
    placeHolder: 'main',
    validateInput: (input) =>
      input.trim().length === 0 ? vscode.l10n.t('A base branch is required.') : undefined,
  });
  const trimmed = value?.trim();
  return trimmed === undefined || trimmed.length === 0 ? undefined : trimmed;
}

async function confirmCost(preview: ReviewCostPreview): Promise<boolean> {
  const proceed = vscode.l10n.t('Review');
  const detail = vscode.l10n.t(
    '{0} reviewer(s) over {1} changed file(s), up to {2} tokens and {3} tool calls in total.',
    preview.dimensions.length,
    preview.changedFileCount,
    preview.estimatedMaxTokens,
    preview.estimatedMaxToolCalls,
  );
  const choice = await vscode.window.showWarningMessage(
    vscode.l10n.t('Run this review?'),
    { modal: true, detail },
    proceed,
  );
  return choice === proceed;
}

async function reviewMyChanges(dependencies: ReviewMyChangesCommandDependencies): Promise<void> {
  const rootKey = dependencies.currentRootKey();
  if (rootKey === undefined) {
    await vscode.window.showWarningMessage(
      vscode.l10n.t('Open a workspace folder before reviewing changes.'),
    );
    return;
  }
  const source = await pickSource();
  if (source === undefined) return;
  const baseBranch = source === 'branch' ? await askBaseBranch() : undefined;
  if (source === 'branch' && baseBranch === undefined) return;

  const reviewGuidanceMarkdown = await dependencies.readReviewGuidance();
  const prepared = await dependencies.service.prepare({
    rootKey,
    runId: dependencies.newRunId(),
    epochs: dependencies.currentEpochs(),
    source,
    ...(baseBranch === undefined ? {} : { baseBranch }),
    ...(reviewGuidanceMarkdown === undefined ? {} : { reviewGuidanceMarkdown }),
  });
  if (prepared.emptyReason !== undefined) {
    await vscode.window.showInformationMessage(vscode.l10n.t('Nothing to review.'));
    return;
  }
  if (!(await confirmCost(prepared.preview))) return;

  const result = await dependencies.service.run(prepared, {
    rootKey,
    runId: dependencies.newRunId(),
    epochs: dependencies.currentEpochs(),
  });
  await vscode.window.showInformationMessage(
    vscode.l10n.t('Review found {0} finding(s) in the Problems panel.', result.findings.length),
  );
}

/** Reviews uncommitted changes, or the branch against a chosen base, with read-only reviewers. */
export function registerReviewMyChangesCommand(
  dependencies: ReviewMyChangesCommandDependencies,
): vscode.Disposable {
  return vscode.commands.registerCommand(COMMAND_ID, () => reviewMyChanges(dependencies));
}
