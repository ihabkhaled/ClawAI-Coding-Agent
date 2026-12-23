import { chronological } from '../core/conversation-rewind';

import type { FeatureHost } from './feature-host.types';
import type { PlanAnswer, PlanConversationPort } from './plan-comment-service.types';

type PlanConversationHost = Pick<FeatureHost, 'backend' | 'chatView' | 'coordinator' | 'state'>;

/** The conversation a plan was written in, and the only one its review talks to. */
export class PlanConversation implements PlanConversationPort {
  /** The panel each reviewed conversation was opened in, so one review opens one panel. */
  private readonly panels = new Map<string, string>();

  constructor(private readonly host: PlanConversationHost) {}

  accountId(): string | undefined {
    return this.host.state.snapshot.user?.id;
  }

  activeThreadId(): string | undefined {
    return this.host.chatView.activeThreadId();
  }

  async newestAnswer(threadId: string): Promise<PlanAnswer | undefined> {
    const messages = chronological(await this.host.backend().listMessages(threadId));
    const newest = messages
      .filter(({ role, content }) => role === 'ASSISTANT' && content.trim().length > 0)
      .at(-1);
    return newest === undefined ? undefined : { messageId: newest.id, text: newest.content };
  }

  async run(threadId: string, requestId: string, prompt: string): Promise<void> {
    const sessionId = await this.panelFor(threadId);
    await this.host.coordinator.runAgent({
      // Bound to the thread: without it the coordinator starts a new conversation.
      admission: this.host.coordinator.captureAdmission(threadId),
      content: prompt,
      contextMode: 'none',
      requestId,
      ...(sessionId === undefined ? {} : { sessionId }),
    });
  }

  cancel(requestId: string): Promise<void> {
    return this.host.coordinator.cancel(requestId);
  }

  private async panelFor(threadId: string): Promise<string | undefined> {
    const known = this.panels.get(threadId);
    if (known !== undefined && this.host.chatView.holdsThread(threadId)) return known;
    const opened = await this.host.coordinator.openChat(threadId);
    if (opened !== undefined) this.panels.set(threadId, opened);
    return opened;
  }
}
