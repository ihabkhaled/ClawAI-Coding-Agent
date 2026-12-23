import { threadLineageSchema } from '../core/conversation-branch';

import { threadSchema, type ChatThread } from './contracts';

import type { ThreadLineage } from '../core/conversation-branch.types';
import type { RemoteRequester } from './remote-session-client';

/**
 * Copies a conversation up to and including one message into a new thread.
 *
 * The server does the copying (`POST /chat-threads/:id/branch`), so nothing is
 * sent again and the original is only read. It counts as one new chat in the
 * user's daily limit.
 */
export function branchThread(
  request: RemoteRequester,
  threadId: string,
  fromMessageId: string,
): Promise<ChatThread> {
  return request(`/chat-threads/${encodeURIComponent(threadId)}/branch`, threadSchema, {
    method: 'POST',
    body: { fromMessageId },
  });
}

/** The thread this one was branched from, and the threads branched from it. */
export function fetchThreadLineage(
  request: RemoteRequester,
  threadId: string,
): Promise<ThreadLineage> {
  return request(`/chat-threads/${encodeURIComponent(threadId)}/lineage`, threadLineageSchema);
}
