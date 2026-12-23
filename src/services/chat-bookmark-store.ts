import {
  bookmarksOf,
  parseChatBookmarks,
  withBookmark,
  withoutBookmark,
} from '../core/chat-bookmarks';
import { CHAT_BOOKMARKS_STATE_KEY } from '../core/chat-navigation.constants';

import type {
  ChatBookmark,
  ChatBookmarkId,
  ChatBookmarkRecord,
} from '../core/chat-bookmarks.types';
import type * as vscode from 'vscode';

/**
 * The bookmarked answers of the signed-in account, kept on this computer. Another account never
 * sees them, and only ids and times are stored, so no conversation text reaches the disk.
 */
export class ChatBookmarkStore {
  constructor(
    private readonly memory: Pick<vscode.Memento, 'get' | 'update'>,
    private readonly account: () => string | undefined,
  ) {}

  list(): readonly ChatBookmark[] {
    const account = this.account();
    return account === undefined ? [] : bookmarksOf(this.read(), account);
  }

  /** False when nobody is signed in or the list is full. */
  async add(bookmark: ChatBookmark): Promise<boolean> {
    const account = this.account();
    const next = account === undefined ? undefined : withBookmark(this.read(), account, bookmark);
    if (next === undefined) return false;
    await this.memory.update(CHAT_BOOKMARKS_STATE_KEY, next);
    return true;
  }

  async remove(bookmark: ChatBookmarkId): Promise<void> {
    const account = this.account();
    if (account === undefined) return;
    await this.memory.update(
      CHAT_BOOKMARKS_STATE_KEY,
      withoutBookmark(this.read(), account, bookmark),
    );
  }

  private read(): ChatBookmarkRecord {
    return parseChatBookmarks(this.memory.get<unknown>(CHAT_BOOKMARKS_STATE_KEY));
  }
}
