export interface RunEndedWatch {
  /** Runs one command on the run, or nothing once the run is known to be over. */
  readonly unlessEnded: (command: () => Promise<void>) => Promise<void>;
  /** Throws the held refusal when the stream never said how the run ended. */
  readonly assertExplained: (
    terminalEvent: string | undefined,
    signal: AbortSignal | undefined,
  ) => void;
}
