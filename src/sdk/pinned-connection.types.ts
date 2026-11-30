/** The only addresses a request may connect to: every one of them passed its guard. */
export interface ConnectionPin {
  readonly addresses: readonly string[];
}

/**
 * `fetch` that is told where it may connect. Without a pin nothing was judged
 * (the user turned the check off), and the platform's own fetch is used.
 */
export type PinnedFetch = (
  input: string,
  init: RequestInit,
  pin?: ConnectionPin,
) => Promise<Response>;

/** What decides whether plain Node sends a request through an environment proxy. */
export interface NodeProxyRuntime {
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly execArgv: readonly string[];
  /** Whether this Node has the feature at all; older ones ignore the variable. */
  readonly supported: boolean;
}
