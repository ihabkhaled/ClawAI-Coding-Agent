import { createRuntimeSnapshot, reduceRuntimeEvent } from '../core/runtime/runtime-event-reducer';
import { seedResumedRuntimeRun } from '../core/runtime/runtime-resumed-run';
import { createSteeringQueue } from '../core/runtime/runtime-steering-queue';

import { ExplicitScopeExecutor, parseExplicitRunScope } from './runtime-explicit-scope';
import { RuntimeToolDispatcher } from './runtime-tool-dispatcher';

import type { RuntimeJournaledInvocation } from '../core/runtime/runtime-resumed-run.types';
import type { RuntimeBudgetState } from '../core/runtime/runtime-run-budget';
import type { RuntimeRunServiceDependencies, RuntimeRunStart } from './runtime-run-service';

export interface RuntimeRunRecovery {
  readonly budget: RuntimeBudgetState;
  readonly lastEventSequence: number;
  /** The calls the journal lists: none of them may be requested a second time. */
  readonly invocations?: readonly RuntimeJournaledInvocation[];
}

/**
 * This process's own ledger, which publishes the next event after the cursor.
 *
 * It never receives backend events. With nothing journaled it is therefore opened
 * with `run.created` as `start()` does, and nothing about it is relaxed.
 */
function recoveredLedger(input: RuntimeRunStart, recovery: RuntimeRunRecovery, nowMs: number) {
  if (recovery.lastEventSequence < 0) {
    return reduceRuntimeEvent(createRuntimeSnapshot(), {
      schemaVersion: '2.0',
      epochs: input.epochs,
      eventId: `event:${input.runId}:0`,
      runId: input.runId,
      sequence: 0,
      sensitivity: 'sensitive-redacted',
      timestamp: new Date(nowMs).toISOString(),
      type: 'run.created',
      visibility: 'user',
      payload: {},
    });
  }
  return seedResumedRuntimeRun(createRuntimeSnapshot(), {
    runId: input.runId,
    epochs: input.epochs,
    lastSequence: recovery.lastEventSequence,
    invocations: recovery.invocations ?? [],
    // The dispatcher is restored from this same state, so later usage is checked against it.
    budget: { limits: recovery.budget.budget, usage: recovery.budget.usage },
  });
}

export function createRecoveredRuntimeRun(
  input: RuntimeRunStart,
  recovery: RuntimeRunRecovery,
  dependencies: RuntimeRunServiceDependencies,
) {
  const explicitScope = parseExplicitRunScope(input.prompt);
  const executor =
    explicitScope === undefined
      ? dependencies.executor
      : new ExplicitScopeExecutor(dependencies.executor, explicitScope);
  return {
    controller: new AbortController(),
    currentTurnId: input.turnId,
    dispatcher: new RuntimeToolDispatcher({
      budget: input.budget,
      consumeModelLifecycleBudget: false,
      currentEpochs: dependencies.currentEpochs,
      definitions: input.definitions,
      epochs: input.epochs,
      executor,
      now: () => dependencies.clock.now(),
      policy: dependencies.policy,
      ...(dependencies.hooks === undefined ? {} : { hooks: dependencies.hooks }),
      soleRootKey: dependencies.soleRootKey,
      receiptId: dependencies.receiptId,
      restoredBudgetState: recovery.budget,
      runId: input.runId,
      startedAtMs: recovery.budget.startedAtMs,
      turnId: input.turnId,
    }),
    nextSequence: Math.max(recovery.lastEventSequence, 0) + 1,
    snapshot: recoveredLedger(input, recovery, dependencies.clock.now()),
    start: input,
    steering: createSteeringQueue(input.runId, input.epochs),
  };
}

export function recoverRuntimeRun(
  input: RuntimeRunStart,
  recovery: RuntimeRunRecovery,
  dependencies: RuntimeRunServiceDependencies,
) {
  const current = dependencies.currentEpochs();
  if (
    input.epochs.account !== current.account ||
    input.epochs.workspace !== current.workspace ||
    input.epochs.target !== current.target ||
    input.epochs.policy !== current.policy
  ) {
    throw new Error('Runtime run epochs are stale');
  }
  if (JSON.stringify(input.budget) !== JSON.stringify(recovery.budget.budget)) {
    throw new Error('Recovered runtime budget does not match its start contract');
  }
  if (!Number.isInteger(recovery.lastEventSequence) || recovery.lastEventSequence < -1) {
    throw new Error('Recovered runtime event sequence is invalid');
  }
  return createRecoveredRuntimeRun(input, recovery, dependencies);
}
