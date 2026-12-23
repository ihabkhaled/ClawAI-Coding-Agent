import * as vscode from 'vscode';

import { contextMeterReading, parseContextMeterRequest } from '../../core/context-meter-message';
import { CONTEXT_METER_EXTRA_ID } from '../../core/context-meter.constants';

import type { ContextMeterCompactEndedMessage } from '../../core/context-meter-message.types';
import type { FeatureHost, RegisterFeature } from '../feature-host.types';

/** The conversation is one of the account's own, or open in a panel now. */
function knowsThread(host: FeatureHost, threadId: string): boolean {
  return (
    host.state.snapshot.history.some((entry) => entry.id === threadId) ||
    host.chatView.holdsThread(threadId)
  );
}

/**
 * Summarizes the conversation the button was pressed in.
 *
 * It runs the existing compaction for that named conversation, as accepting the
 * inline offer does: the button says what it does, so there is no second
 * question, and a panel focused since cannot be summarized by mistake. The
 * original conversation is kept.
 */
async function compact(host: FeatureHost, threadId: string): Promise<void> {
  if (!knowsThread(host, threadId)) return;
  if (host.state.snapshot.busy) {
    // Not awaited: the notice resolves only when the user closes it.
    void vscode.window.showInformationMessage(
      vscode.l10n.t('Wait for the running answer to finish, then summarize the conversation.'),
    );
    return;
  }
  await host.coordinator.commands.compactConversationUnattended(threadId);
}

/** Answers the panel's context meter; a malformed message is ignored. */
export const registerContextMeter: RegisterFeature = (host) => [
  host.chatView.extras.on(CONTEXT_METER_EXTRA_ID, async (payload, panel) => {
    const request = parseContextMeterRequest(payload);
    if (request === undefined) return;
    if (request.type === 'measure') {
      await panel.reply(contextMeterReading(request, host.state.snapshot));
      return;
    }
    try {
      await compact(host, request.threadId);
    } finally {
      const ended: ContextMeterCompactEndedMessage = { type: 'compactEnded' };
      await panel.reply(ended);
    }
  }),
];
