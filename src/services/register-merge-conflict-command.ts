import * as vscode from 'vscode';

import { manualResolutionMessage, plainNotice, proposalDetails } from './merge-conflict-messages';

import type { MergeConflictService } from './merge-conflict-service';
import type {
  MergeConflictFileProposal,
  MergeConflictFileRefusal,
  MergeConflictReview,
} from './merge-conflict-service.types';
import type { SafeEditService } from './safe-edit-service';

export interface MergeConflictCommandDependencies {
  /** The selected workspace folder's key; throws when no folder is open. */
  readonly rootKey: () => string;
  readonly service: Pick<MergeConflictService, 'review'>;
  readonly safeEdit: Pick<SafeEditService, 'previewAndApply'>;
}

/** Each conflict is one model answer on the person's allowance, so the count is shown first. */
async function confirmQuestions(count: number): Promise<boolean> {
  const proceed = vscode.l10n.t('Continue');
  const answer = await vscode.window.showWarningMessage(
    vscode.l10n.t('Ask the model {0} question(s) to resolve these conflicts?', String(count)),
    {
      modal: true,
      detail: vscode.l10n.t(
        'One question for each conflict. Each one is a full model answer and uses your plan allowance.',
      ),
    },
    proceed,
  );
  return answer === proceed;
}

/** Undefined when the user cancelled. */
async function reviewWithProgress(
  deps: MergeConflictCommandDependencies,
  rootKey: string,
): Promise<MergeConflictReview | undefined> {
  return vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: vscode.l10n.t('Resolving merge conflicts'),
      cancellable: true,
    },
    async (progress, token) => {
      const abort = new AbortController();
      const cancelled = token.onCancellationRequested(() => {
        abort.abort();
      });
      if (token.isCancellationRequested) abort.abort();
      try {
        return await deps.service.review(rootKey, {
          signal: abort.signal,
          confirmQuestions,
          onProgress: ({ filePath, hunk, hunkCount }) => {
            progress.report({
              message: vscode.l10n.t(
                '{0}: conflict {1} of {2}',
                plainNotice(filePath),
                String(hunk),
                String(hunkCount),
              ),
            });
          },
        });
      } catch (error: unknown) {
        if (abort.signal.aborted) return undefined;
        throw error;
      } finally {
        cancelled.dispose();
      }
    },
  );
}

/**
 * Shows the reason for every resolution before the normal edit approval. The
 * diff approval shows no reasons, and the most permissive mode skips it.
 */
async function acceptsReasons(files: readonly MergeConflictFileProposal[]): Promise<boolean> {
  const review = vscode.l10n.t('Review changes');
  const answer = await vscode.window.showInformationMessage(
    vscode.l10n.t('Use the proposed resolutions for {0} file(s)?', String(files.length)),
    { modal: true, detail: proposalDetails(files) },
    review,
  );
  return answer === review;
}

async function applyReview(
  deps: MergeConflictCommandDependencies,
  rootKey: string,
  review: MergeConflictReview,
): Promise<void> {
  if (review.plan === undefined) return;
  const proposed = review.files.filter(
    (file): file is MergeConflictFileProposal => file.status === 'proposed',
  );
  const accepted = await acceptsReasons(proposed);
  // The plan's paths are relative to the folder the review ran in.
  if (accepted && deps.rootKey() !== rootKey) {
    throw new Error(vscode.l10n.t('The selected workspace folder is no longer available.'));
  }
  const result = accepted ? await deps.safeEdit.previewAndApply(review.plan) : { applied: false };
  void vscode.window.showInformationMessage(
    result.applied
      ? vscode.l10n.t(
          'Conflicts resolved in {0} file(s). Check and save them, then stage them and continue the merge yourself. ClawAI did not stage or commit anything.',
          String(proposed.length),
        )
      : vscode.l10n.t('Merge conflict resolution was not applied.'),
  );
}

async function resolveMergeConflicts(deps: MergeConflictCommandDependencies): Promise<void> {
  const rootKey = deps.rootKey();
  const review = await reviewWithProgress(deps, rootKey);
  if (review === undefined) {
    void vscode.window.showInformationMessage(
      vscode.l10n.t('Resolving merge conflicts was cancelled. No file was changed.'),
    );
    return;
  }
  if (review.declined === true) {
    void vscode.window.showInformationMessage(
      vscode.l10n.t('Nothing was asked. No file was changed.'),
    );
    return;
  }
  if (review.files.length === 0) {
    void vscode.window.showInformationMessage(vscode.l10n.t('No merge conflicts found.'));
    return;
  }
  const refused = review.files.filter(
    (file): file is MergeConflictFileRefusal => file.status === 'refused',
  );
  if (refused.length > 0) void vscode.window.showWarningMessage(manualResolutionMessage(refused));
  await applyReview(deps, rootKey, review);
}

/**
 * `clawAI.resolveMergeConflicts`: lists Git's conflicted files, proposes a
 * resolution per conflict with its reason, and applies it only through the
 * reviewed-edit flow (`SafeEditService.previewAndApply`).
 *
 * It never stages, commits, or continues a merge or rebase; the user does that
 * in their own Git tooling. One run at a time.
 */
export function registerMergeConflictCommand(
  deps: MergeConflictCommandDependencies,
): vscode.Disposable {
  let running = false;
  return vscode.commands.registerCommand('clawAI.resolveMergeConflicts', async () => {
    if (!vscode.workspace.isTrusted) {
      void vscode.window.showInformationMessage(
        vscode.l10n.t('Resolving merge conflicts needs a trusted workspace.'),
      );
      return;
    }
    if (running) {
      void vscode.window.showInformationMessage(
        vscode.l10n.t('Merge conflicts are already being resolved.'),
      );
      return;
    }
    running = true;
    try {
      await resolveMergeConflicts(deps);
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      void vscode.window.showErrorMessage(
        vscode.l10n.t('Could not resolve merge conflicts: {0}', reason),
      );
    } finally {
      running = false;
    }
  });
}
