/** Remembers which providers keep failing. A provider that is not known (automatic routing) is never paused. */
export interface ProviderCircuit {
  /** A run ended because this provider was unavailable. */
  readonly recordFailure: (provider: string | undefined) => void;
  /** A run completed on this provider: its failures are forgotten. */
  readonly recordSuccess: (provider: string | undefined) => void;
  /** How much longer the provider is paused; 0 when it may be tried. */
  readonly pausedForMs: (provider: string | undefined) => number;
}

export interface ProviderCircuitEntry {
  /** When the recent failures happened. */
  failures: readonly number[];
  /** The end of the latest pause; `undefined` when it was never paused. */
  pausedUntil: number | undefined;
}
