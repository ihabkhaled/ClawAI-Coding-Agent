import type { SubAgentTaskStatus } from '../core/multi-agent-dag';

/** One task as a list shows it. */
export interface SubAgentTaskSummary {
  readonly taskId: string;
  readonly goal: string;
  readonly status: SubAgentTaskStatus;
  /** Tokens of the attempts that ended; undefined before the first one does. */
  readonly tokens: number | undefined;
}

/** The clock a retry waits on; injected so a test can fire the wait by hand. */
export interface SubAgentRetryTiming {
  readonly now: () => number;
  /** In [0, 1); spreads the waits of tasks that failed together. */
  readonly random: () => number;
  /**
   * Runs `done` after `delayMs`, never before this returns. The returned
   * function cancels the wait.
   */
  readonly schedule: (delayMs: number, done: () => void) => () => void;
}
