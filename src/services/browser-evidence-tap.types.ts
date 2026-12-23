/** One browser tool call, as an observer sees it. */
export interface BrowserCall {
  readonly runId: string;
  readonly operation: string;
  /** The browser session the call names, when it names one. */
  readonly browserSessionId: string | undefined;
}

/**
 * Watches the agent's browser calls. It is told about each one and decides
 * nothing: whatever it does, the call and its result are unchanged.
 */
export interface BrowserCallObserver {
  started(call: BrowserCall): void;
  /** `structured` is what the tool returned, already through the external-text guard. */
  completed(call: BrowserCall, structured: unknown): void;
  failed(call: BrowserCall, error: unknown): void;
}
