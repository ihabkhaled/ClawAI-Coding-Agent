import * as vscode from 'vscode';

import { runSetupAction } from './setup-action';

import type { CompactionOfferHost } from './chat-compaction-offer-host';
import type { ControlMessage, InboundMessage } from './chat-inbound-message';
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

/** Signing in and out, stopping a request, and the answer to a compaction offer. */
export async function handleSessionControl(
  actions: ChatViewActions,
  offers: Pick<CompactionOfferHost, 'handleReport'>,
  request: ControlMessage,
): Promise<boolean> {
  if (request.type === 'connect') await actions.connect(request);
  else if (request.type === 'logout') await actions.logout();
  else if (request.type === 'cancel') await actions.cancel(request.requestId);
  else return offers.handleReport(request);
  return true;
}

export async function handleRuntimeControl(
  actions: ChatViewActions,
  request: ControlMessage,
): Promise<boolean> {
  if (request.type === 'runtimePause') await actions.runtimePause();
  else if (request.type === 'runtimeResume') await actions.runtimeResume();
  else if (request.type === 'runtimeStop') await actions.runtimeStop();
  else if (request.type === 'runtimeSteer') await actions.runtimeSteer(request.message);
  else return false;
  return true;
}
