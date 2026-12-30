import { threadRewindResultSchema } from '../core/conversation-rewind';
import { titleUnderPosture } from '../core/zero-retention';
import { zeroRetentionPosture } from '../core/zero-retention-posture';

import {
  messagePageSchema,
  paginatedSchema,
  threadSchema,
  type ChatMessage,
  type ChatThread,
} from './contracts';
import { THREAD_ORIGIN } from './thread-client.constants';

import type { RoutingMode } from '../core/configuration';
import type { ThreadRewindResult } from '../core/conversation-rewind.types';
import type { RepositoryRef } from '../core/repository-ref.types';
import type { z } from 'zod';

type PatchRequester = <T>(
  path: string,
  schema: z.ZodType<T>,
  options: { method: 'PATCH'; body: unknown },
) => Promise<T>;

/** The fields a chat thread can be renamed, archived or pinned with. */
export interface ThreadPatch {
  readonly title?: string;
  readonly isArchived?: boolean;
  readonly isPinned?: boolean;
}

/**
 * Renames, archives or pins one thread.
 *
 * `PATCH /chat-threads/:id` has accepted `title`, `isArchived` and `isPinned`
 * since before this client existed — the extension simply never called it, so
 * a conversation could be named only by whatever its first message derived and
 * could never be put away. Nothing new was needed on the server.
 *
 * Failures are not swallowed. A rename that did not happen must not look like
 * one that did, because the next thing the user sees is a list that still says
 * the old name and no reason why.
 */
export async function updateThread(
  request: PatchRequester,
  threadId: string,
  patch: ThreadPatch,
): Promise<ChatThread> {
  return request(`/chat-threads/${encodeURIComponent(threadId)}`, threadSchema, {
    method: 'PATCH',
    body: patch,
  });
}

type DeleteRequester = <T>(
  path: string,
  schema: z.ZodType<T>,
  options: { method: 'DELETE' },
) => Promise<T>;

/** Removes one thread and its messages. The server checks the thread is the caller's. */
export async function deleteThread(request: DeleteRequester, threadId: string): Promise<void> {
  await request(`/chat-threads/${encodeURIComponent(threadId)}`, threadSchema, {
    method: 'DELETE',
  });
}

type GetRequester = <T>(path: string, schema: z.ZodType<T>) => Promise<T>;

type PostRequester = <T>(
  path: string,
  schema: z.ZodType<T>,
  options: { method: 'POST'; body: unknown },
) => Promise<T>;

/** What a new thread is opened with. */
export interface ThreadCreateInput {
  title?: string;
  routingMode: RoutingMode;
  preferredProvider?: string;
  preferredModel?: string;
  /** F095: the repository this thread belongs to; credential-free, absent without a git remote. */
  repositoryRef?: RepositoryRef;
}

export async function createThread(
  request: PostRequester,
  input: ThreadCreateInput,
): Promise<ChatThread> {
  // Every thread this extension opens is a coding agent thread, so the origin
  // is set here rather than asked of each caller. The backend defaults an
  // omitted origin to WEB, which would put each run back in the user's own
  // chat list beside conversations they had themselves.
  // The title is made neutral here for the same reason: the server stores it, and a
  // caller that forgot would leave the start of a task on the server.
  const title = titleUnderPosture(input.title, zeroRetentionPosture.current());
  return request('/chat-threads', threadSchema, {
    body: { ...input, ...(title === undefined ? {} : { title }), origin: THREAD_ORIGIN },
    method: 'POST',
  });
}

/**
 * Every thread the account has, archived ones included.
 *
 * Filtering happens on the client rather than through the `isArchived` query
 * the endpoint offers, because the archived browser needs the same list. One
 * request that both views read cannot disagree with itself; two requests can.
 */
export async function listThreads(request: GetRequester, limit: number): Promise<ChatThread[]> {
  // Asked for by origin, not filtered afterwards. The endpoint defaults to WEB,
  // so a request that said nothing would list the user's own conversations and
  // none of this extension's runs — the exact opposite of what is wanted here.
  const result = await request(
    `/chat-threads?limit=${String(limit)}&origin=${THREAD_ORIGIN}`,
    paginatedSchema(threadSchema),
  );
  return result.data;
}

export async function listMessages(
  request: GetRequester,
  threadId: string,
  limit: number,
  before?: string,
): Promise<ChatMessage[]> {
  const older = before === undefined ? '' : `&before=${encodeURIComponent(before)}`;
  const result = await request(
    `/chat-messages/thread/${encodeURIComponent(threadId)}?limit=${String(limit)}${older}`,
    messagePageSchema,
  );
  return result.data;
}

/**
 * Drops every message after `afterMessageId`, keeping that one.
 *
 * `POST /chat-threads/:id/rewind` checks ownership and that the message
 * belongs to this thread before deleting anything, and does both in one
 * transaction on the server. The count comes back so the notice can say what
 * went, rather than claiming a rewind that removed nothing.
 */
export async function rewindThread(
  request: PostRequester,
  threadId: string,
  afterMessageId: string,
): Promise<ThreadRewindResult> {
  return request(`/chat-threads/${encodeURIComponent(threadId)}/rewind`, threadRewindResultSchema, {
    method: 'POST',
    body: { afterMessageId },
  });
}
