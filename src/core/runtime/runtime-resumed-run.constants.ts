import type {
  RuntimeJournaledInvocation,
  RuntimePriorInvocationState,
} from './runtime-resumed-run.types';

/**
 * What a journaled effect state proves. `prepared` proves only the request, and
 * the journal also writes `failed` for any tool event it has no name for, so
 * neither proves how far the call got.
 */
export const RUNTIME_PRIOR_INVOCATION_STATE_BY_EFFECT: Readonly<
  Record<RuntimeJournaledInvocation['effectState'], RuntimePriorInvocationState>
> = {
  prepared: 'unknown',
  executing: 'running',
  committed: 'settled',
  failed: 'unknown',
  cancelled: 'unknown',
};

/** Events that add to a turn which must already be open. */
export const RUNTIME_TURN_CONTENT_EVENT_TYPES: readonly string[] = ['model.delta', 'model.summary'];

export const RUNTIME_INVOCATION_EVENT_TYPES: readonly string[] = [
  'tool.requested',
  'tool.started',
  'tool.completed',
];

export const RUNTIME_STEERING_EVENT_TYPES: readonly string[] = [
  'run.steering.received',
  'run.steering.applied',
  'run.steering.rejected',
];
