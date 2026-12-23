import { z } from 'zod';

import {
  CHAT_NAVIGATION_MAX_ANSWER_LENGTH,
  CODE_BLOCK_MAX_INFO_LENGTH,
  CODE_BLOCK_MAX_LENGTH,
} from './chat-navigation.constants';

const id = z.string().trim().min(1).max(200);

const requestSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('sync') }).strict(),
  z.object({ type: z.literal('pin'), threadId: id, pinned: z.boolean() }).strict(),
  z
    .object({ type: z.literal('bookmark'), threadId: id, messageId: id, bookmarked: z.boolean() })
    .strict(),
  z
    .object({
      type: z.literal('identify'),
      threadId: id,
      requestId: id,
      text: z.string().min(1).max(CHAT_NAVIGATION_MAX_ANSWER_LENGTH),
    })
    .strict(),
  z.object({ type: z.literal('openBookmark'), threadId: id, messageId: id }).strict(),
  z
    .object({
      type: z.literal('code'),
      action: z.enum(['insert', 'apply', 'save', 'open']),
      code: z.string().min(1).max(CODE_BLOCK_MAX_LENGTH),
      info: z.string().max(CODE_BLOCK_MAX_INFO_LENGTH),
    })
    .strict(),
]);

export type ChatNavigationRequest = z.infer<typeof requestSchema>;
export type BookmarkRequest = Extract<ChatNavigationRequest, { type: 'bookmark' }>;
export type CodeBlockRequest = Extract<ChatNavigationRequest, { type: 'code' }>;
export type IdentifyAnswerRequest = Extract<ChatNavigationRequest, { type: 'identify' }>;
export type OpenBookmarkRequest = Extract<ChatNavigationRequest, { type: 'openBookmark' }>;

/** The panel's request, or nothing when it is malformed. */
export function parseChatNavigationRequest(payload: unknown): ChatNavigationRequest | undefined {
  const parsed = requestSchema.safeParse(payload);
  return parsed.success ? parsed.data : undefined;
}
