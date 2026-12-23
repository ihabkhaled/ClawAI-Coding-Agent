import * as vscode from 'vscode';

import { visibleThreads } from '../core/thread-list';

import type { ChatThread } from '../backend/contracts';
import type { ConversationPinHost, ConversationPinPick } from './conversation-pin.types';

export function conversationTitle(thread: ChatThread | undefined): string {
  const title = thread?.title?.trim() ?? '';
  return title.length === 0 ? vscode.l10n.t('Untitled conversation') : title;
}

/**
 * Pins or unpins one conversation on the server, so the pin follows the account to every computer.
 * The list in memory changes only after the server agreed, and only while the same account is
 * signed in.
 */
export async function setConversationPinned(
  host: ConversationPinHost,
  threadId: string,
  isPinned: boolean,
): Promise<void> {
  const account = host.state.snapshot.user?.id;
  const updated = await host.backend().updateThread(threadId, { isPinned });
  const { history, user } = host.state.snapshot;
  if (user?.id !== account) return;
  host.state.update({
    history: history.some((entry) => entry.id === threadId)
      ? history.map((entry) => (entry.id === threadId ? { ...entry, isPinned } : entry))
      : [{ ...updated, isPinned }, ...history],
  });
}

/** The palette's way to the same thing, for any conversation in the history. */
export async function pickConversationToPin(host: ConversationPinHost): Promise<void> {
  const threads = visibleThreads(host.state.snapshot.history);
  if (threads.length === 0) {
    void vscode.window.showInformationMessage(vscode.l10n.t('There are no conversations to pin.'));
    return;
  }
  const items = threads.map((thread): ConversationPinPick => {
    const pinned = thread.isPinned === true;
    return {
      label: conversationTitle(thread),
      ...(pinned ? { description: vscode.l10n.t('Pinned') } : {}),
      pinned,
      threadId: thread.id,
    };
  });
  const picked = await vscode.window.showQuickPick(items, {
    placeHolder: vscode.l10n.t('Choose a conversation to pin, or a pinned one to unpin'),
    title: vscode.l10n.t('Pin or unpin a conversation'),
  });
  if (picked !== undefined) await setConversationPinned(host, picked.threadId, !picked.pinned);
}
