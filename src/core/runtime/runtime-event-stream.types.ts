export type RuntimeDispatchState = {
  readonly failureController: AbortController;
  readonly pendingDispatches: Set<Promise<void>>;
  failure?: Error;
};

/** What one cleanly closed connection delivered. */
export type RuntimeCleanClose = {
  /** The cursor moved: at least one new event arrived. */
  readonly progressed: boolean;
  readonly openMs: number;
  /** A local tool still running holds the allowance open: the backend is waiting for it. */
  readonly pendingToolCalls: number;
};

export type RuntimeCleanCloseAllowance = {
  /** The wait before reopening; throws once the allowance is spent. */
  delayBeforeReopen(close: RuntimeCleanClose): number;
};
