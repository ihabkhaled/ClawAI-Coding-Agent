import type { DurableRunJournal } from '../durable-run-journal';
import type { RuntimeBudgetProjection, RuntimeRunSnapshot } from './runtime-event-reducer';
import type { RuntimeEvent } from './runtime-protocol.schemas';

/** How far a call requested before the restart had provably got. */
export type RuntimePriorInvocationState = 'unknown' | 'running' | 'settled';

/** The little a resumed ledger knows about the history before its cursor. */
export interface RuntimeResumedHistory {
  /** The journal's cursor. Nothing at or before it was reduced into this ledger. */
  readonly afterSequence: number;
  /** Every call the journal lists as requested before the restart. */
  readonly invocations: Readonly<Record<string, RuntimePriorInvocationState>>;
  /** The first steering number counted after the resume; unset until one arrives. */
  readonly steeringBaseline: number | undefined;
}

/** A run picked up part-way. Only such a run may refer to history it does not hold. */
export interface ResumedRuntimeRunSnapshot extends RuntimeRunSnapshot {
  readonly resumed: RuntimeResumedHistory;
}

export type RuntimeJournaledInvocation = Pick<
  DurableRunJournal['invocations'][number],
  'effectState' | 'invocationId'
>;

export interface RuntimeResumeSeed {
  readonly runId: string;
  readonly epochs: RuntimeEvent['epochs'];
  /** The journal's cursor; -1 means it recorded nothing. */
  readonly lastSequence: number;
  readonly invocations: readonly RuntimeJournaledInvocation[];
  /** Only for a ledger whose later budget events are counted from this very state. */
  readonly budget?: RuntimeBudgetProjection;
}

/** A run as the reducer is shown it for one event, and the history left after that event. */
export interface RuntimeRelationLoan {
  readonly run: ResumedRuntimeRunSnapshot;
  readonly history: RuntimeResumedHistory;
  /** An invocation entry that exists only while the reducer checks the event. */
  readonly lentInvocationId?: string;
}
