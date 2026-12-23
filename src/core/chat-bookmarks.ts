import { z } from 'zod';

import { MAX_CHAT_BOOKMARKS } from './chat-navigation.constants';

import type { ChatBookmark, ChatBookmarkId, ChatBookmarkRecord } from './chat-bookmarks.types';

const recordSchema = z.record(
  z.string(),
  z.array(
    z
      .object({
        threadId: z.string(),
        messageId: z.string(),
        createdAt: z.number().int().nonnegative(),
      })
      .strict(),
  ),
);

/** What was stored, or an empty record when it cannot be read. */
export function parseChatBookmarks(stored: unknown): ChatBookmarkRecord {
  const parsed = recordSchema.safeParse(stored);
  return parsed.success ? parsed.data : {};
}

export function bookmarksOf(record: ChatBookmarkRecord, account: string): readonly ChatBookmark[] {
  return Object.hasOwn(record, account) ? (record[account] ?? []) : [];
}

export function isSameBookmark(left: ChatBookmarkId, right: ChatBookmarkId): boolean {
  return left.threadId === right.threadId && left.messageId === right.messageId;
}

/** The record with one more bookmark, newest first; nothing when the account's list is full. */
export function withBookmark(
  record: ChatBookmarkRecord,
  account: string,
  bookmark: ChatBookmark,
): ChatBookmarkRecord | undefined {
  const others = bookmarksOf(record, account).filter((entry) => !isSameBookmark(entry, bookmark));
  if (others.length >= MAX_CHAT_BOOKMARKS) return undefined;
  return { ...record, [account]: [bookmark, ...others] };
}

export function withoutBookmark(
  record: ChatBookmarkRecord,
  account: string,
  bookmark: ChatBookmarkId,
): ChatBookmarkRecord {
  const kept = bookmarksOf(record, account).filter((entry) => !isSameBookmark(entry, bookmark));
  return { ...record, [account]: kept };
}
