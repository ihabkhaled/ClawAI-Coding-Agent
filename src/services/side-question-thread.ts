import { SIDE_QUESTION_THREAD_TITLE } from '../core/side-question';

import type { BackendClient } from '../backend/backend-client';

/**
 * The threads side questions go to, one each, archived immediately.
 *
 * Archived at creation, not later: a thread that appears in history for even a
 * moment has already polluted the list the user was trying to keep clean.
 *
 * One per question, because a question may carry an excerpt of a conversation.
 * A shared thread would show that excerpt to every later question, about any
 * other conversation, and would outlive a change of account.
 */
export class SideQuestionThread {
  constructor(private readonly backend: () => BackendClient) {}

  async open(): Promise<string> {
    // One client for both calls: signing in elsewhere must not split them.
    const client = this.backend();
    const created = await client.createThread({
      title: SIDE_QUESTION_THREAD_TITLE,
      routingMode: 'AUTO',
    });
    await client.updateThread(created.id, { isArchived: true });
    return created.id;
  }
}
