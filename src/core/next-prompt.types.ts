import type { ExtensionSnapshot } from './extension-state';

/** The state a next prompt depends on. */
export type NextPromptSnapshot = Pick<
  ExtensionSnapshot,
  | 'agentMode'
  | 'approvalRequest'
  | 'busy'
  | 'connected'
  | 'history'
  | 'lastError'
  | 'questionRequest'
  | 'runtime'
  | 'user'
>;

/** What was true before the work started, to tell afterwards which conversation it was in. */
export interface NextPromptBaseline {
  readonly userId: string | undefined;
  /** Conversation id to a value that changes when it gains a message. */
  readonly conversations: ReadonlyMap<string, string>;
  readonly runs: ReadonlySet<string>;
}

/** What the panel may send. */
export interface NextPromptRequest {
  readonly type: 'want' | 'drop';
  readonly threadId: string;
}

/** What the host sends to the panel. */
export type NextPromptMessage =
  | { readonly type: 'finished' }
  | { readonly type: 'clear' }
  | { readonly type: 'suggestion'; readonly threadId: string; readonly text: string };
