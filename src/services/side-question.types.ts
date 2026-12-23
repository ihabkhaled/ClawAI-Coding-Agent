import type { ConversationExcerpt } from '../core/conversation-excerpt.types';
import type { RewindableMessage } from '../core/conversation-rewind.types';

/** What asking a side question needs to reach. */
export interface SideQuestionDependencies {
  /** The conversation the user is looking at; it is only ever read. */
  readonly activeThreadId: () => string | undefined;
  readonly listMessages: (threadId: string, limit: number) => Promise<RewindableMessage[]>;
  /** A new archived thread for this one question. */
  readonly scratchThreadId: () => Promise<string>;
  readonly ask: (threadId: string, prompt: string) => Promise<string>;
  readonly openAnswer: (markdown: string) => Promise<void>;
}

/** What reading the open conversation gave: something to offer, nothing, or a failure. */
export interface SideQuestionBackground {
  readonly excerpt?: ConversationExcerpt;
  readonly unreadable: boolean;
}
