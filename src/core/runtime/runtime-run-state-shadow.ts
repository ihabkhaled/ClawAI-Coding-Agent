import { isPriorRuntimeInvocation } from './runtime-resumed-run';
import { runStateFromStatus, transition } from './runtime-run-state';
import {
  RUNTIME_SHADOW_MAX_RECORDS_PER_RUN,
  RUNTIME_SHADOW_NAMED_EVENT_TYPES,
  RUNTIME_SHADOW_OUTSTANDING_INVOCATION_STATUSES,
  RUNTIME_SHADOW_WORK_EVENT_TYPES,
} from './runtime-run-state-shadow.constants';
import { RUNTIME_BUDGET_EXHAUSTED_CODE } from './runtime-run-state.constants';

import type { RuntimeRunSnapshot } from './runtime-event-reducer';
import type { RuntimeEvent } from './runtime-protocol.schemas';
import type {
  RuntimeRunStateRecorder,
  RuntimeRunStateTracking,
} from './runtime-run-state-shadow.types';
import type { RuntimeRunState, RuntimeRunTransitionEvent } from './runtime-run-state.types';

function hasOutstandingInvocation(run: RuntimeRunSnapshot): boolean {
  return Object.values(run.invocations).some((invocation) =>
    RUNTIME_SHADOW_OUTSTANDING_INVOCATION_STATUSES.some((status) => status === invocation.status),
  );
}

/** The failure code is compared, never recorded. */
function failureCode(event: RuntimeEvent): string | undefined {
  const reason = event.payload.reason;
  if (reason === null || typeof reason !== 'object' || !('code' in reason)) return undefined;
  return typeof reason.code === 'string' ? reason.code : undefined;
}

/**
 * Whether this result ends no wait the shadow knows of: another call is still
 * out, or this one was requested before a restart the ledger never saw.
 */
function endsNoKnownWait(next: RuntimeRunSnapshot, event: RuntimeEvent): boolean {
  return (
    hasOutstandingInvocation(next) || isPriorRuntimeInvocation(next, event.payload.invocationId)
  );
}

/** The state the reducer's own projection says the run is in. */
function projectedState(run: RuntimeRunSnapshot, code?: string): RuntimeRunState {
  const state = runStateFromStatus(run.status, code);
  return state === 'RUNNING' && hasOutstandingInvocation(run) ? 'WAITING_TOOL' : state;
}

function workTransition(state: RuntimeRunState): RuntimeRunTransitionEvent {
  if (state === 'CREATED' || state === 'PLANNING') return 'run.started';
  return state === 'PAUSED' ? 'run.resumed' : 'observation.status';
}

/**
 * The table event one admitted runtime event stands for.
 *
 * Tool calls may run side by side, so only the first request enters
 * WAITING_TOOL and only the last result leaves it. Anything the table has no
 * word for is an observation.
 */
function transitionFor(
  state: RuntimeRunState,
  event: RuntimeEvent,
  next: RuntimeRunSnapshot,
): RuntimeRunTransitionEvent {
  const named = RUNTIME_SHADOW_NAMED_EVENT_TYPES.find((type) => type === event.type);
  if (named !== undefined) return named;
  if (RUNTIME_SHADOW_WORK_EVENT_TYPES.some((type) => type === event.type)) {
    return workTransition(state);
  }
  // The backend's `run.paused` is a credit refusal that ends the run: no resume exists.
  if (event.type === 'run.failed' || event.type === 'run.paused') {
    return failureCode(event) === RUNTIME_BUDGET_EXHAUSTED_CODE ? 'budget.exhausted' : 'run.failed';
  }
  if (event.type === 'tool.requested') {
    return state === 'WAITING_TOOL' ? 'observation.status' : 'tool.requested';
  }
  if (event.type === 'tool.completed') {
    return endsNoKnownWait(next, event) ? 'observation.status' : 'tool.completed';
  }
  return 'observation.status';
}

/**
 * Runs the run-state table beside the reducer, in shadow.
 *
 * It is told about an event only after the reducer admitted it. It reads the two
 * projections and changes neither: it cannot reject, reorder or rewrite an
 * event. Where the table disagrees, it records that and carries on from the
 * reducer's own view, so one disagreement is one record and not a cascade.
 */
export class RuntimeRunStateShadow {
  /** Keyed by the projection itself: a rolled-back or evicted one takes its entry with it. */
  private readonly tracked = new WeakMap<RuntimeRunSnapshot, RuntimeRunStateTracking>();

  constructor(private readonly record: RuntimeRunStateRecorder) {}

  /** `previous` is undefined for the event that created the run. Never throws. */
  observe(
    previous: RuntimeRunSnapshot | undefined,
    next: RuntimeRunSnapshot | undefined,
    event: RuntimeEvent,
  ): void {
    try {
      if (next !== undefined) this.advance(previous, next, event);
    } catch {
      // Shadow mode: a failing recorder, or the shadow itself, must not reach the run.
    }
  }

  private advance(
    previous: RuntimeRunSnapshot | undefined,
    next: RuntimeRunSnapshot,
    event: RuntimeEvent,
  ): void {
    if (previous === undefined) {
      this.tracked.set(next, { state: 'CREATED', recorded: 0 });
      return;
    }
    const tracking = this.tracked.get(previous) ?? {
      state: projectedState(previous),
      recorded: 0,
    };
    const step = transitionFor(tracking.state, event, next);
    const result = transition(tracking.state, step);
    if (result.ok) {
      this.tracked.set(next, { state: result.state, recorded: tracking.recorded });
      return;
    }
    // Stored before recording, so a throwing recorder does not lose the state.
    this.tracked.set(next, {
      state: projectedState(next, failureCode(event)),
      recorded: tracking.recorded + 1,
    });
    if (tracking.recorded >= RUNTIME_SHADOW_MAX_RECORDS_PER_RUN) return;
    this.record({
      runId: event.runId,
      eventId: event.eventId,
      sequence: event.sequence,
      eventType: event.type,
      from: tracking.state,
      transition: step,
    });
  }
}
