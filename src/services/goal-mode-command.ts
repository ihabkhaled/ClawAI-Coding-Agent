import * as vscode from 'vscode';

export interface GoalModeCommandDependencies {
  /** Opens a new conversation whose panel starts on the goal form. */
  readonly openForm: () => Promise<string | undefined>;
}

/**
 * The palette command: a new conversation, ready for a goal.
 *
 * It opens a conversation of its own rather than changing whichever panel
 * happens to be in front, because a goal runs for many turns and should not
 * be mixed into a conversation the user was having about something else.
 */
export async function startGoalModeCommand(
  dependencies: GoalModeCommandDependencies,
): Promise<void> {
  if ((await dependencies.openForm()) !== undefined) return;
  await vscode.window.showWarningMessage(
    vscode.l10n.t('Open the ClawAI panel first, then start goal mode.'),
  );
}
