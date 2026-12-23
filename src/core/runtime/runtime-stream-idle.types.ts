/** What the caller should do after checking the idle window. */
export type RuntimeStreamIdleVerdict = 'ok' | 'reattach' | 'fail';

export interface RuntimeStreamIdleTracker {
  readonly idleMs: number;
  /**
   * A non-heartbeat event of this type arrived. A substantive one starts the
   * window over; a progress-only one does so only below the progress ceiling.
   */
  recordEvent(type: string): void;
  /** Heartbeats alone never reset the window; this only judges it. */
  evaluate(pendingToolCalls: number): RuntimeStreamIdleVerdict;
}
