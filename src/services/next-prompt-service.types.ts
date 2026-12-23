import type { RewindableMessage } from '../core/conversation-rewind.types';
import type { NextPromptMessage, NextPromptSnapshot } from '../core/next-prompt.types';

export interface NextPromptPorts {
  /** The user's setting and workspace trust, read each time. */
  readonly enabled: () => boolean;
  readonly snapshot: () => NextPromptSnapshot;
  readonly messages: (threadId: string) => Promise<RewindableMessage[]>;
  readonly ask: (prompt: string, signal: AbortSignal) => Promise<string>;
  /** To every open panel. */
  readonly publish: (message: NextPromptMessage) => void;
  readonly failed: (error: unknown) => void;
  readonly now: () => number;
  /**
   * Takes one suggestion from today's allowance, false when it is used up.
   * Absent means no daily limit.
   */
  readonly takeDaily?: () => boolean;
}

export interface PendingNextPrompt {
  readonly threadId: string;
  readonly userId: string | undefined;
  readonly controller: AbortController;
}
