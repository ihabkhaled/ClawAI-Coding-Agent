/**
 * The runtime events that show a run is at work. The backend sends no
 * `run.started` and no `run.resumed`: the first of these is what moves a run out
 * of CREATED, and out of PAUSED once it is picked up again.
 */
export const RUNTIME_SHADOW_WORK_EVENT_TYPES = [
  'run.claimed',
  'run.provider-dispatched',
  'model.turn.started',
] as const;

/** Runtime events that carry the same name in the transition table. */
export const RUNTIME_SHADOW_NAMED_EVENT_TYPES = [
  'run.completed',
  'run.cancelled',
  'run.blocked',
  'run.paused',
] as const;

/** An invocation in one of these is still being waited for. */
export const RUNTIME_SHADOW_OUTSTANDING_INVOCATION_STATUSES = ['requested', 'running'] as const;

/** Past this many records for one run the shadow stays quiet, so no stream can flood the log. */
export const RUNTIME_SHADOW_MAX_RECORDS_PER_RUN = 20;

export const RUNTIME_SHADOW_LOG_MESSAGE =
  'ClawAI run-state shadow saw an illegal transition. Nothing was changed.';
