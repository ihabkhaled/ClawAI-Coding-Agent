import * as vscode from 'vscode';

import { runSetupAction } from './setup-action';

import type { InboundMessage } from './chat-inbound-message';
import type { ChatViewActions } from './chat-view-actions';

/**
 * The messages the panel sends on its own, rather than because someone
 * clicked. Grouped so the click dispatcher stays one readable chain.
 */
export async function handlePanelReport(
  actions: ChatViewActions,
  request: InboundMessage,
  sourceSessionId: string,
): Promise<boolean> {
  if (request.type === 'conversationTokens') {
    await actions.conversationTokens(request.threadId, request.tokens);
  } else if (request.type === 'dropUris') {
    await actions.dropUris(request.uriList, request.shiftKey);
  } else if (request.type === 'dictationUnavailable') {
    await actions.dictationUnavailable(request.code);
  } else if (request.type === 'rewindToMessage') {
    await vscode.commands.executeCommand('clawAI.rewindConversation', {
      sessionId: sourceSessionId,
      messageId: request.messageId,
    });
  } else if (request.type === 'attachBrowserState') {
    await vscode.commands.executeCommand('clawAI.attachBrowserState');
  } else if (request.type === 'openFolder') {
    await actions.openFolder();
  } else if (request.type === 'setupAction') await runSetupAction(request.action);
  else return false;
  return true;
}
