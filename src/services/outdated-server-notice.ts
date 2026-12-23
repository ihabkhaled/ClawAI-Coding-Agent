import * as vscode from 'vscode';

/** Tells the user their server is old. It informs only: nothing is blocked, and nothing waits for an answer. */
export function showOutdatedServerNotice(): void {
  void vscode.window.showWarningMessage(
    vscode.l10n.t(
      'Your ClawAI server is out of date. Chat and edits still work, but the newer agent needs a server update. Update your server, or ask the person who runs it.',
    ),
  );
}
