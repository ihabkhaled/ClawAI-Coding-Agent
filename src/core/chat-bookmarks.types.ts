/** A bookmarked answer. Ids and a time only: no text of the conversation is kept on disk. */
export interface ChatBookmark {
  readonly threadId: string;
  readonly messageId: string;
  readonly createdAt: number;
}

export type ChatBookmarkId = Pick<ChatBookmark, 'messageId' | 'threadId'>;

/** The bookmarks of every account used on this computer, by account key. */
export type ChatBookmarkRecord = Readonly<Record<string, readonly ChatBookmark[]>>;
