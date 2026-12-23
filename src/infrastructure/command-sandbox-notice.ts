import * as vscode from 'vscode';

let warned = false;

/**
 * Says, once per window, that the sandbox the user turned on is not there.
 *
 * Every command result says so too, but the model reads those. The person who
 * chose `auto` has to be told by the editor.
 */
export function warnUnsandboxed(): void {
  if (warned) return;
  warned = true;
  void vscode.window.showWarningMessage(
    vscode.l10n.t(
      'No command sandbox works on this computer, so the agent runs its commands with your own permissions. To refuse commands instead, choose a specific sandbox in the setting {0}.',
      'clawAI.commandSandbox.mode',
    ),
  );
}
