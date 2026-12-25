import { historyHoldsOutsideText } from '../core/outside-answer';
import { OUTSIDE_ANSWER_READ_LIMIT } from '../core/outside-answer.constants';
import { unlessStopped } from '../core/unless-stopped';

import type { BackendClient } from '../backend/backend-client';
import type { ReadOutsideHistory } from '../core/outside-answer.types';

/**
 * Whether the conversation's answers were built from outside text. A history
 * that cannot be read is unknown; a stopped run stops the read.
 */
export function backendOutsideAnswers(
  backend: () => Pick<BackendClient, 'listMessages'>,
): ReadOutsideHistory {
  return async (threadId, signal) => {
    try {
      return await historyHoldsOutsideText(async (before) => {
        signal?.throwIfAborted();
        const page = backend().listMessages(threadId, OUTSIDE_ANSWER_READ_LIMIT, before);
        return unlessStopped(page, signal);
      });
    } catch {
      signal?.throwIfAborted();
      return 'unknown';
    }
  };
}
