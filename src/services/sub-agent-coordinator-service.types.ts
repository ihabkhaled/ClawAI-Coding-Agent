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
