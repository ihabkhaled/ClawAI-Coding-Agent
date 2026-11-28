import { withoutRuntimeRunIdentities } from './runtime-event-identity';
import { reduceRuntimeEvent } from './runtime-event-reducer';
import {
  RUNTIME_INVOCATION_EVENT_TYPES,
  RUNTIME_PRIOR_INVOCATION_STATE_BY_EFFECT,
  RUNTIME_STEERING_EVENT_TYPES,
  RUNTIME_TURN_CONTENT_EVENT_TYPES,
} from './runtime-resumed-run.constants';
import { admitRuntimeRunCollection, selectActiveRuntimeRun } from './runtime-run-collection';

import type {
  RuntimeInvocationProjection,
  RuntimeRunSnapshot,
  RuntimeSnapshot,
} from './runtime-event-reducer';
import type { RuntimeEvent } from './runtime-protocol.schemas';
import type {
  ResumedRuntimeRunSnapshot,
  RuntimePriorInvocationState,
  RuntimeRelationLoan,
  RuntimeResumeSeed,
} from './runtime-resumed-run.types';

export function isResumedRuntimeRun(run: RuntimeRunSnapshot): run is ResumedRuntimeRunSnapshot {
  return 'resumed' in run;
}

/** Whether the journal lists this call as requested before the restart. */
export function isPriorRuntimeInvocation(run: RuntimeRunSnapshot, invocationId: unknown): boolean {
  return (
    typeof invocationId === 'string' &&
    isResumedRuntimeRun(run) &&
    Object.hasOwn(run.resumed.invocations, invocationId)
  );
}

function resumedRun(seed: RuntimeResumeSeed): RuntimeRunSnapshot {
  const run: RuntimeRunSnapshot = {
    budget: seed.budget,
    epochs: seed.epochs,
    invocationOrder: [],
    invocations: {},
    lastSequence: seed.lastSequence,
    phase: undefined,
    runId: seed.runId,
    status: 'running',
    steering: {},
    steeringNextSequence: 0,
    steeringOrder: [],
    timeline: [],
    turnOrder: [],
    turns: {},
  };
  // Sequence 0 is always run.created, so a cursor there leaves nothing to refer back to.
  if (seed.lastSequence === 0) return run;
  const resumed: ResumedRuntimeRunSnapshot = {
    ...run,
    resumed: {
      afterSequence: seed.lastSequence,
      invocations: Object.fromEntries(
        seed.invocations.map(({ effectState, invocationId }) => [
          invocationId,
          RUNTIME_PRIOR_INVOCATION_STATE_BY_EFFECT[effectState],
        ]),
      ),
      steeringBaseline: undefined,
    },
  };
  return resumed;
}

/**
 * Opens a ledger for a run picked up at its journal's cursor.
 *
 * A run the ledger already holds is never replaced. With a cursor of -1 there is
 * nothing to open: the stream replays the run from `run.created`.
 */
export function seedResumedRuntimeRun(
  snapshot: RuntimeSnapshot,
  seed: RuntimeResumeSeed,
): RuntimeSnapshot {
  if (seed.lastSequence < 0 || snapshot.runs[seed.runId] !== undefined) return snapshot;
  const collection = admitRuntimeRunCollection(snapshot.runs, snapshot.runOrder, seed.runId);
  const runs = { ...collection.runs, [seed.runId]: resumedRun(seed) };
  return {
    ...snapshot,
    activeRunId: selectActiveRuntimeRun(snapshot.activeRunId, seed.runId, runs),
    eventIds: withoutRuntimeRunIdentities(snapshot.eventIds, collection.evictedRunId),
    runOrder: collection.order,
    runs,
  };
}

function asHeld(run: ResumedRuntimeRunSnapshot): RuntimeRelationLoan {
  return { history: run.resumed, run };
}

/** The turn open at the cursor. Once this ledger holds any turn, no other can predate it. */
function lendTurn(run: ResumedRuntimeRunSnapshot, turnId: string): RuntimeRelationLoan {
  if (run.turnOrder.length > 0) return asHeld(run);
  return {
    history: run.resumed,
    run: {
      ...run,
      turnOrder: [turnId],
      turns: { [turnId]: { status: 'streaming', textBytes: 0 } },
    },
  };
}

/** The status the reducer must find for this event to be legal, given what is proven. */
function lentStatus(
  prior: RuntimePriorInvocationState,
  type: string,
): RuntimeInvocationProjection['status'] {
  if (prior === 'settled') return 'succeeded';
  if (prior === 'running') return 'running';
  return type === 'tool.completed' ? 'running' : 'requested';
}

/**
 * A call the journal lists, and no other. The reducer refuses a second
 * `tool.requested` for it as a duplicate. Its name is not journaled, so the
 * entry is taken back and nothing invented stays in the projection.
 */
function lendInvocation(
  run: ResumedRuntimeRunSnapshot,
  type: string,
  invocationId: string,
): RuntimeRelationLoan {
  const prior = Object.hasOwn(run.resumed.invocations, invocationId)
    ? run.resumed.invocations[invocationId]
    : undefined;
  if (prior === undefined) return asHeld(run);
  const entry = { operation: '', status: lentStatus(prior, type), toolName: '' };
  return {
    history: {
      ...run.resumed,
      invocations: {
        ...run.resumed.invocations,
        [invocationId]: type === 'tool.started' ? 'running' : 'settled',
      },
    },
    lentInvocationId: invocationId,
    run: {
      ...run,
      invocationOrder: [...run.invocationOrder, invocationId],
      invocations: { ...run.invocations, [invocationId]: entry },
    },
  };
}

/**
 * The backend numbers steering across the whole run. The count is learned once,
 * from the first receipt, and cannot exceed the events before the cursor.
 */
function learnSteeringCount(run: ResumedRuntimeRunSnapshot, sequence: number): RuntimeRelationLoan {
  const { resumed } = run;
  if (
    resumed.steeringBaseline !== undefined ||
    sequence < run.steeringNextSequence ||
    sequence > resumed.afterSequence
  ) {
    return asHeld(run);
  }
  return {
    history: { ...resumed, steeringBaseline: sequence },
    run: { ...run, steeringNextSequence: sequence },
  };
}

/** A message received before the restart, now applied or rejected. Each number is used once. */
function lendEarlierSteering(
  run: ResumedRuntimeRunSnapshot,
  steeringId: string,
  sequence: number,
): RuntimeRelationLoan {
  const limit = run.resumed.steeringBaseline ?? run.resumed.afterSequence;
  const used = Object.values(run.steering).some((entry) => entry.sequence === sequence);
  if (sequence >= limit || used) return asHeld(run);
  return {
    history: run.resumed,
    run: {
      ...run,
      steering: { ...run.steering, [steeringId]: { sequence, status: 'received' } },
      steeringNextSequence: Math.max(run.steeringNextSequence, sequence + 1),
      steeringOrder: [...run.steeringOrder, steeringId],
    },
  };
}

function lendSteering(
  run: ResumedRuntimeRunSnapshot,
  type: string,
  steeringId: string,
  sequence: number,
): RuntimeRelationLoan {
  if (Object.hasOwn(run.steering, steeringId)) return asHeld(run);
  return type === 'run.steering.received'
    ? learnSteeringCount(run, sequence)
    : lendEarlierSteering(run, steeringId, sequence);
}

/** Reads ids only. The reducer still validates the whole payload and its envelope. */
function lendPriorRelation(
  run: ResumedRuntimeRunSnapshot,
  event: RuntimeEvent,
): RuntimeRelationLoan {
  const { invocationId, sequence, steeringId, turnId } = event.payload;
  if (RUNTIME_TURN_CONTENT_EVENT_TYPES.includes(event.type) && typeof turnId === 'string') {
    return lendTurn(run, turnId);
  }
  if (RUNTIME_INVOCATION_EVENT_TYPES.includes(event.type) && typeof invocationId === 'string') {
    return lendInvocation(run, event.type, invocationId);
  }
  if (!RUNTIME_STEERING_EVENT_TYPES.includes(event.type)) return asHeld(run);
  return typeof steeringId === 'string' && typeof sequence === 'number'
    ? lendSteering(run, event.type, steeringId, sequence)
    : asHeld(run);
}

function withRun(snapshot: RuntimeSnapshot, run: RuntimeRunSnapshot): RuntimeSnapshot {
  return { ...snapshot, runs: { ...snapshot.runs, [run.runId]: run } };
}

function withoutLoan(run: RuntimeRunSnapshot, invocationId: string): RuntimeRunSnapshot {
  return {
    ...run,
    invocationOrder: run.invocationOrder.filter((candidate) => candidate !== invocationId),
    invocations: Object.fromEntries(
      Object.entries(run.invocations).filter(([candidate]) => candidate !== invocationId),
    ),
  };
}

/**
 * `reduceRuntimeEvent` for a ledger that may hold a resumed run.
 *
 * Any other run goes straight to the reducer. For a resumed one, the single
 * relation an event makes to history before the cursor is lent to the reducer,
 * which then runs every one of its own checks: sequence, epochs, terminal state,
 * payload schema, envelope correlation and status order.
 */
export function reduceResumableRuntimeEvent(
  snapshot: RuntimeSnapshot,
  event: RuntimeEvent,
): RuntimeSnapshot {
  const run = snapshot.runs[event.runId];
  if (run === undefined || !isResumedRuntimeRun(run)) return reduceRuntimeEvent(snapshot, event);
  const loan = lendPriorRelation(run, event);
  const lent = withRun(snapshot, loan.run);
  const next = reduceRuntimeEvent(lent, event);
  // A replay changes nothing, so the loan is dropped with it.
  if (next === lent) return snapshot;
  const reduced = next.runs[event.runId];
  if (reduced === undefined) return next;
  const kept =
    loan.lentInvocationId === undefined ? reduced : withoutLoan(reduced, loan.lentInvocationId);
  const resumed: ResumedRuntimeRunSnapshot = { ...kept, resumed: loan.history };
  return withRun(next, resumed);
}
