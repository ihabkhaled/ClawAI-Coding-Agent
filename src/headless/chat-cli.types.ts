import type { HeadlessContext } from './headless-context.types';

/**
 * A person at a keyboard, as the chat sees them. The process supplies one made
 * from readline; a test supplies a script.
 */
export interface ChatTerminal {
  /**
   * Shows `prompt` and returns the next line the person types, or `undefined`
   * at the end of input (Ctrl+D) and when `signal` aborts. Anything typed while
   * nothing was asked is dropped, so a keypress made during a run can never
   * answer an approval question that appears later.
   */
  readonly ask: (prompt: string, signal?: AbortSignal) => Promise<string | undefined>;
  /** Called on every Ctrl+C. */
  readonly onInterrupt: (handler: () => void) => void;
  readonly close: () => void;
}

/** Where the chat keeps what was typed, so the up arrow still works next time. */
export interface ChatHistoryStore {
  readonly load: () => Promise<readonly string[]>;
  readonly add: (message: string) => Promise<void>;
}

/** What the process gives the chat besides its arguments, environment and output. */
export interface ChatContext extends Omit<HeadlessContext, 'readPiped' | 'readSpend'> {
  /** Absent when there is no real terminal: the chat then refuses to start. */
  readonly terminal?: ChatTerminal | undefined;
  readonly history?: ChatHistoryStore | undefined;
  /** Ends the process at once; used for a second Ctrl+C while a run does not stop. */
  readonly forceExit?: ((code: number) => void) | undefined;
}
