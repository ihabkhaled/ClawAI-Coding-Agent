import * as vscode from 'vscode';

import type { MergeConflictFileResult, MergeConflictService } from './merge-conflict-service';
import type { SafeEditService } from './safe-edit-service';

export interface MergeConflictCommandDependencies {
  readonly rootKey: string;
  readonly service: Pick<MergeConflictService, 'review'>;
  readonly safeEdit: Pick<SafeEditService, 'previewAndApply'>;
}

function manualResolutionMessage(refused: readonly MergeConflictFileResult[]): string {
  const paths = refused.map((file) => file.filePath).join(', ');
  return vscode.l10n.t('{0} file(s) need a manual resolution: {1}', refused.length, paths);
}

async function resolveMergeConflicts(deps: MergeConflictCommandDependencies): Promise<void> {
  const review = await deps.service.review(deps.rootKey);
  if (review.files.length === 0) {
    await vscode.window.showInformationMessage(vscode.l10n.t('No merge conflicts found.'));
    return;
  }

  const refused = review.files.filter((file) => file.status === 'refused');
  if (refused.length > 0) {
    await vscode.window.showWarningMessage(manualResolutionMessage(refused));
  }
  if (review.plan === undefined) return;

  const result = await deps.safeEdit.previewAndApply(review.plan);
  if (!result.applied) {
    await vscode.window.showInformationMessage(
      vscode.l10n.t('Merge conflict resolution was not applied.'),
    );
  }
}

/**
 * `clawAI.resolveMergeConflicts`: lists Git's conflicted files, proposes a
 * reviewed resolution per conflict, and applies it only through the normal
 * reviewed-edit flow (`SafeEditService.previewAndApply`).
 *
 * Deliberately does nothing else: no stage, no commit, and no continuing a
 * merge or rebase. Doing any of those is a separate, explicitly approved
 * step the user takes afterwards in their own Git tooling, never this
 * command.
 */
export function registerMergeConflictCommand(
  deps: MergeConflictCommandDependencies,
): vscode.Disposable {
  return vscode.commands.registerCommand('clawAI.resolveMergeConflicts', async () => {
    try {
      await resolveMergeConflicts(deps);
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      await vscode.window.showErrorMessage(
        vscode.l10n.t('Could not resolve merge conflicts: {0}', reason),
      );
    }
  });
}
