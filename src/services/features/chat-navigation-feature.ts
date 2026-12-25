import * as vscode from 'vscode';

import { isSameBookmark } from '../../core/chat-bookmarks';
import {
  parseChatNavigationRequest,
  type BookmarkRequest,
  type ChatNavigationRequest,
  type IdentifyAnswerRequest,
  type OpenBookmarkRequest,
} from '../../core/chat-navigation-message';
import {
  CHAT_NAVIGATION_EXTRA_ID,
  RECENT_ANSWERS_READ,
} from '../../core/chat-navigation.constants';
import { chronological } from '../../core/conversation-rewind';
import { ChatBookmarkStore } from '../chat-bookmark-store';
import { CodeBlockActions } from '../code-block-actions';
import { withFailureNotice } from '../command-failure-notice';
import {
  conversationTitle,
  pickConversationToPin,
  setConversationPinned,
} from '../conversation-pin';
import { webTextReview } from '../web-text-session';

import type { ChatExtraReply } from '../../webview/chat-extras.types';
import type { FeatureDisposable, FeatureHost, RegisterFeature } from '../feature-host.types';

/** Bookmarks belong to one account on one server. */
function accountKey({ state }: FeatureHost): string | undefined {
  const { backendUrl, connected, user } = state.snapshot;
  return connected && user !== undefined ? `${backendUrl} ${user.id}` : undefined;
}

function assertKnownThread(host: FeatureHost, threadId: string): void {
  if (
    !host.state.snapshot.history.some((entry) => entry.id === threadId) &&
    !host.chatView.holdsThread(threadId)
  ) {
    throw new Error(vscode.l10n.t('That ClawAI conversation is no longer available.'));
  }
}

function titleOf(host: FeatureHost, threadId: string): string {
  return conversationTitle(host.state.snapshot.history.find((entry) => entry.id === threadId));
}

function bookmarksMessage(host: FeatureHost, store: ChatBookmarkStore) {
  return {
    type: 'bookmarks',
    pinned: host.state.snapshot.history
      .filter(({ isArchived, isPinned }) => isPinned === true && isArchived !== true)
      .map(({ id }) => id),
    items: store.list().map(({ createdAt, messageId, threadId }) => ({
      added: new Date(createdAt).toLocaleDateString(vscode.env.language),
      messageId,
      threadId,
      title: titleOf(host, threadId),
    })),
  };
}

/** The saved message a finished answer became. The panel only learns ids when it loads history. */
async function savedMessageId(
  host: FeatureHost,
  { text, threadId }: IdentifyAnswerRequest,
): Promise<string | null> {
  const messages = await host.backend().listMessages(threadId, RECENT_ANSWERS_READ);
  const same = messages.filter(
    ({ content, role }) => role === 'ASSISTANT' && content.trim() === text.trim(),
  );
  return chronological(same).at(-1)?.id ?? null;
}

async function changeBookmark(
  host: FeatureHost,
  store: ChatBookmarkStore,
  { bookmarked, messageId, threadId }: BookmarkRequest,
): Promise<void> {
  if (bookmarked) {
    assertKnownThread(host, threadId);
    if (!(await store.add({ createdAt: Date.now(), messageId, threadId }))) {
      void vscode.window.showWarningMessage(
        vscode.l10n.t('The bookmark list is full. Remove one, then try again.'),
      );
    }
  } else {
    await store.remove({ messageId, threadId });
  }
  await host.chatView.postExtra(CHAT_NAVIGATION_EXTRA_ID, bookmarksMessage(host, store));
}

async function openBookmark(
  host: FeatureHost,
  store: ChatBookmarkStore,
  request: OpenBookmarkRequest,
): Promise<void> {
  if (!store.list().some((entry) => isSameBookmark(entry, request))) return;
  const { messageId, threadId } = request;
  await host.chatView.revealThread(threadId, titleOf(host, threadId));
  // Posted after the conversation itself, so the answer is there to jump to.
  await host.chatView.postExtra(CHAT_NAVIGATION_EXTRA_ID, { type: 'jump', messageId, threadId });
}

/** Sends the list again when the account or the conversation titles change. */
function followAccount(host: FeatureHost, store: ChatBookmarkStore): FeatureDisposable {
  let account: string | undefined;
  let history: unknown;
  const unsubscribe = host.state.subscribe((snapshot) => {
    const current = accountKey(host);
    if (current === account && snapshot.history === history) return;
    account = current;
    history = snapshot.history;
    void host.chatView.postExtra(CHAT_NAVIGATION_EXTRA_ID, bookmarksMessage(host, store));
  });
  return { dispose: unsubscribe };
}

/** Pins, bookmarks and the buttons on code blocks. Finding and quoting stay inside the panel. */
export const registerChatNavigation: RegisterFeature = (host) => {
  const store = new ChatBookmarkStore(host.context.globalState, () => accountKey(host));
  const codeBlocks = new CodeBlockActions({
    safeEdits: host.safeEdits,
    scope: host.workspaceScope,
    webTextReview: () =>
      webTextReview(host.coordinator.sessionControls, host.chatView.activeThreadId()),
  });

  const handle = async (request: ChatNavigationRequest, panel: ChatExtraReply): Promise<void> => {
    switch (request.type) {
      case 'sync':
        await panel.reply(bookmarksMessage(host, store));
        return;
      case 'pin':
        assertKnownThread(host, request.threadId);
        await setConversationPinned(host, request.threadId, request.pinned);
        return;
      case 'bookmark':
        await changeBookmark(host, store, request);
        return;
      case 'identify':
        assertKnownThread(host, request.threadId);
        await panel.reply({
          type: 'identified',
          messageId: await savedMessageId(host, request),
          requestId: request.requestId,
        });
        return;
      case 'openBookmark':
        await openBookmark(host, store, request);
        return;
      case 'code':
        await codeBlocks.run(request);
    }
  };

  return [
    codeBlocks,
    followAccount(host, store),
    vscode.commands.registerCommand('clawAI.pinConversation', () =>
      withFailureNotice(() => pickConversationToPin(host)),
    ),
    host.chatView.extras.on(CHAT_NAVIGATION_EXTRA_ID, async (payload, panel) => {
      const request = parseChatNavigationRequest(payload);
      if (request !== undefined) await withFailureNotice(() => handle(request, panel));
    }),
  ];
};
