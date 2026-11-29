import * as vscode from 'vscode';

import type { ChatViewProvider } from '../webview/chat-view-provider';

/** Reopens the chat tab closed last, or says there is none. */
export function registerReopenClosedChatCommand(
  chatView: Pick<ChatViewProvider, 'reopenClosedSession'>,
): vscode.Disposable {
  return vscode.commands.registerCommand('clawAI.reopenClosedChat', async () => {
    const sessionId = await chatView.reopenClosedSession();
    if (sessionId === undefined) {
      await vscode.window.showInformationMessage(
        vscode.l10n.t('No recently closed ClawAI chat to reopen.'),
      );
    }
  });
}
