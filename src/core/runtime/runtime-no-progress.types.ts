import type { RepetitionCall, RepetitionCallKind, StuckInfo } from '../repetition-guard.types';

/** What a failed call told the model. */
export interface RuntimeFailure {
  readonly code: string;
  readonly message: string;
}

export interface RuntimeNoProgressState {
  /** The latest calls since the last successful change; a success is `undefined`. */
  readonly recent: (string | undefined)[];
  /** Advised failures over the whole run; never goes down. */
  spent: number;
  stuck: boolean;
}

export interface RuntimeNoProgressOptions {
  /** Told once, when the run is stuck; the caller ends the run. */
  readonly onStuck: (info: StuckInfo) => void;
}

/** One run's failures that lead nowhere, whichever calls produced them. */
export interface RuntimeNoProgressWatch {
  /** A call ran and succeeded; only a change starts progress over. */
  readonly succeeded: (kind: RepetitionCallKind) => void;
  /**
   * A call failed. Returns the note for the model once the same cause keeps
   * coming back. `mayStop` is false for a tool whose answer changes over time:
   * it is advised, and never ends the run.
   */
  readonly failed: (
    call: RepetitionCall,
    failure: RuntimeFailure,
    mayStop: boolean,
  ) => string | undefined;
}
