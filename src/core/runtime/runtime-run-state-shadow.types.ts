import type { RuntimeRunState, RuntimeRunTransitionEvent } from './runtime-run-state.types';

/** One admitted event the run-state table would have refused. Ids, states and event types only. */
export interface RuntimeRunStateDisagreement {
  readonly runId: string;
  readonly eventId: string;
  readonly sequence: number;
  /** The runtime event that was admitted. */
  readonly eventType: string;
  /** The state the table had the run in. */
  readonly from: RuntimeRunState;
  /** The table event that runtime event stood for. */
  readonly transition: RuntimeRunTransitionEvent;
}

export type RuntimeRunStateRecorder = (disagreement: RuntimeRunStateDisagreement) => void;

export interface RuntimeRunStateTracking {
  readonly state: RuntimeRunState;
  readonly recorded: number;
}
