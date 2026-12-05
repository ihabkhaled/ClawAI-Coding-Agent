import * as vscode from 'vscode';

import type { GoalModePanel } from '../webview/goal-mode-markup.types';

export interface GoalModeCommandDependencies {
  /** The panel the user is looking at, or `undefined` when none is open. */
  readonly activePanel: () => GoalModePanel | undefined;
}

/**
 * The command that opens goal mode in the panel.
 *
 * Goal mode replaces the ordinary composer rather than adding a second place
 * to type beside it, so this command only ever opens the form in the panel
 * the user already has open — it never creates one of its own.
 */
export async function startGoalModeCommand(
  dependencies: GoalModeCommandDependencies,
): Promise<void> {
  const panel = dependencies.activePanel();
  if (panel === undefined) {
    await vscode.window.showWarningMessage(
      vscode.l10n.t('Open the ClawAI panel first, then start goal mode.'),
    );
    return;
  }
  await panel.target.webview.postMessage({ type: 'goalModeOpen' });
}
