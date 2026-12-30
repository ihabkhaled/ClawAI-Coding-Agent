import { createRuntimeSnapshot, type RuntimeSnapshot } from '../core/runtime/runtime-event-reducer';
import { RuntimeStuckError } from '../core/runtime/runtime-repetition';
import { reduceResumableRuntimeEvent } from '../core/runtime/runtime-resumed-run';
import { RuntimeBudgetExhaustedError } from '../core/runtime/runtime-run-budget';
import {
  acknowledgeSteering,
  applySteering as applyQueuedSteering,
  closeSteeringQueue,
  createSteeringQueue,
  receiveSteering as receiveQueuedSteering,
  steeringMessageSchema,
  type SteeringQueueSnapshot,
} from '../core/runtime/runtime-steering-queue';
import { parseToolInvocation } from '../core/runtime/runtime-tool-contracts';
import { toolOutcome } from '../core/tool-outcome';

import { ExplicitScopeExecutor, parseExplicitRunScope } from './runtime-explicit-scope';
import { recoverRuntimeRun } from './runtime-run-recovery';
import { RuntimeToolDispatcher } from './runtime-tool-dispatcher';

export type {
  RuntimeClock,
  RuntimeEventSink,
  RuntimeRunServiceDependencies,
  RuntimeRunStart,
  RuntimeRunStartReceipt,
  RuntimeRunTransportPort,
} from './runtime-run-service.types';

import type { RuntimeEvent } from '../core/runtime/runtime-protocol.schemas';
import type {
  Continuation,
  ToolInvocation,
  ToolResult,
} from '../core/runtime/runtime-tool-contracts';
import type { RuntimeRunRecovery } from './runtime-run-recovery';
import type {
  RuntimeRunServiceDependencies,
  RuntimeRunStart,
  RuntimeRunStartReceipt,
} from './runtime-run-service.types';

interface ActiveRuntimeRun {
  readonly controller: AbortController;
  readonly dispatcher: RuntimeToolDispatcher;
  readonly start: RuntimeRunStart;
  currentTurnId: string;
  nextSequence: number;
  snapshot: RuntimeSnapshot;
  steering: SteeringQueueSnapshot;
}

type RuntimeTerminalLifecycle = 'blocked' | 'cancelled' | 'completed' | 'failed';

/**
 * Whether this tool result ends the run locally.
 *
 * `cancelled` and `denied` are human decisions to stop, so they end the run
 * whatever the continuation says. Everything else defers to the continuation:
 * `continue` means the protocol loop is still running and this result is simply
 * the model's next input.
 *
 * A `failed` result used to end the run even under `continue`, and the two
 * halves of the protocol then disagreed. The backend does the right thing with
 * a failed step — it hands the error back to the model, which adapts and asks
 * for the next tool — so it kept streaming while the extension had already
 * cleared its active run. The next legitimate `tool.requested` hit
 * `beginModelTurn` with nothing active and threw, and the user was shown the
 * raw string "No runtime run is active" as the assistant's answer, eleven
 * seconds into a run whose only sin was one tool returning an error. The run
 * was also left alive on the backend, holding the single-run slot against the
 * next prompt. Observed in the permission sweep, Ask-for-approval cell.
 */
function terminalSteeringLifecycle(
  result: ToolResult,
  continuation: Continuation,
): RuntimeTerminalLifecycle | undefined {
  if (result.status === 'cancelled') return 'cancelled';
  if (result.status === 'denied') return 'blocked';
  if (continuation.action === 'continue') return undefined;
  return result.status === 'succeeded' ? 'completed' : 'failed';
}

function epochsMatch(left: ToolInvocation['epochs'], right: ToolInvocation['epochs']): boolean {
  return (
    left.account === right.account &&
    left.workspace === right.workspace &&
    left.target === right.target &&
    left.policy === right.policy
  );
}

function runtimeEvent(
  active: ActiveRuntimeRun,
  invocation: ToolInvocation,
  result: ToolResult,
  now: number,
): RuntimeEvent {
  const sequence = active.nextSequence;
  return {
    schemaVersion: '2.0',
    epochs: active.start.epochs,
    eventId: `event:${invocation.invocationId}:${String(sequence)}`,
    runId: active.start.runId,
    sequence,
    timestamp: new Date(now).toISOString(),
    type: 'tool.completed',
    visibility: 'user',
    sensitivity: 'sensitive-redacted',
    payload: {
      invocationId: invocation.invocationId,
      // Derived here because this is where the whole result is. The event
      // carries the summary rather than the result itself: the result may hold
      // workspace contents, and this event is read by the panel.
      outcome: toolOutcome(result.structured),
      receipt: {
        durationMs: result.receipt.durationMs,
        outputBytes: result.receipt.outputBytes,
        receiptId: result.receipt.receiptId,
        redactionApplied: result.receipt.redactionApplied,
        truncated: result.receipt.truncated,
      },
      status: result.status,
    },
  };
}

function eventFor(
  active: ActiveRuntimeRun,
  type: RuntimeEvent['type'],
  payload: RuntimeEvent['payload'],
  now: number,
  turnId?: string,
): RuntimeEvent {
  const sequence = active.nextSequence;
  return {
    schemaVersion: '2.0',
    epochs: active.start.epochs,
    eventId: `event:${active.start.runId}:${String(sequence)}`,
    runId: active.start.runId,
    sequence,
    sensitivity: 'sensitive-redacted',
    timestamp: new Date(now).toISOString(),
    type,
    visibility: 'user',
    ...(turnId === undefined ? {} : { turnId }),
    payload,
  };
}

function budgetPayload(active: ActiveRuntimeRun): RuntimeEvent['payload'] {
  const { budget, usage } = active.dispatcher.snapshot.budget;
  return { limits: budget, usage };
}

export class RuntimeRunService {
  private active: ActiveRuntimeRun | undefined;
  private completed: ActiveRuntimeRun | undefined;
  private starting = false;

  constructor(private readonly dependencies: RuntimeRunServiceDependencies) {}

  get snapshot(): RuntimeSnapshot {
    return this.active?.snapshot ?? this.completed?.snapshot ?? createRuntimeSnapshot();
  }

  async start(input: RuntimeRunStart): Promise<RuntimeRunStartReceipt> {
    if (this.active !== undefined || this.starting) {
      throw new Error('A runtime run is already active');
    }
    this.assertCurrentEpochs(input.epochs);
    this.starting = true;
    const completedBeforeStart = this.completed;
    let admittedActive: ActiveRuntimeRun | undefined;
    let remotelyAdmittedRunId: string | undefined;
    try {
      const receipt = await this.dependencies.transport.start(input);
      remotelyAdmittedRunId = receipt.runId;
      const admittedInput = { ...input, runId: receipt.runId };
      this.assertCurrentEpochs(input.epochs);
      const controller = new AbortController();
      const explicitScope = parseExplicitRunScope(input.prompt);
      const executor =
        explicitScope === undefined
          ? this.dependencies.executor
          : new ExplicitScopeExecutor(this.dependencies.executor, explicitScope);
      this.completed = undefined;
      this.active = {
        controller,
        currentTurnId: input.turnId,
        dispatcher: new RuntimeToolDispatcher({
          budget: input.budget,
          consumeModelLifecycleBudget: false,
          currentEpochs: this.dependencies.currentEpochs,
          definitions: admittedInput.definitions,
          epochs: admittedInput.epochs,
          executor,
          now: () => this.dependencies.clock.now(),
          policy: this.dependencies.policy,
          ...(this.dependencies.hooks === undefined ? {} : { hooks: this.dependencies.hooks }),
          soleRootKey: this.dependencies.soleRootKey,
          receiptId: this.dependencies.receiptId,
          runId: admittedInput.runId,
          startedAtMs: this.dependencies.clock.now(),
          turnId: admittedInput.turnId,
        }),
        nextSequence: 0,
        snapshot: createRuntimeSnapshot(),
        start: admittedInput,
        steering: createSteeringQueue(admittedInput.runId, admittedInput.epochs),
      };
      admittedActive = this.active;
      const active = this.requireActive();
      this.publish(active, eventFor(active, 'run.created', {}, this.dependencies.clock.now()));
      return receipt;
    } catch (error) {
      if (admittedActive !== undefined) {
        this.active = undefined;
        this.completed = completedBeforeStart;
      }
      if (remotelyAdmittedRunId !== undefined) {
        try {
          await this.dependencies.transport.cancel(remotelyAdmittedRunId);
        } catch {
          // Preserve the admission failure; cancellation is best-effort compensation.
        }
      }
      throw error;
    } finally {
      this.starting = false;
    }
  }

  recover(input: RuntimeRunStart, recovery: RuntimeRunRecovery): void {
    if (this.active !== undefined || this.starting)
      throw new Error('A runtime run is already active');
    this.active = recoverRuntimeRun(input, recovery, this.dependencies);
  }

  /**
   * Only an ending reaches the panel from here, so a refusal is sent as one:
   * without it a spent budget would be continued and ask for the same thing.
   */
  private announceRefusal(active: ActiveRuntimeRun, result: ToolResult): void {
    if (result.status !== 'denied' && result.status !== 'cancelled') return;
    const ending = result.status === 'denied' ? 'run.blocked' : 'run.cancelled';
    this.publish(active, eventFor(active, ending, {}, this.dependencies.clock.now()));
  }

  /**
   * A run that exhausts an allowance has to END, visibly.
   *
   * `consumeRuntimeBudget` throws when a limit is reached. Nothing here used to
   * recognise that, so no terminal event was published; the caller's `finally`
   * then saw an unfinished run and compensated with a cancel. The backend
   * recorded `lifecycle: cancelled`, no reason reached the webview, and the
   * activity panel kept a live spinner over a run that had stopped minutes
   * earlier. Ending as `run.failed` with the limit that was hit turns a silent
   * stall into something a reader can act on.
   */
  async dispatch(value: unknown, continuation: Continuation): Promise<ToolResult> {
    try {
      return await this.dispatchWithinBudget(value, continuation);
    } catch (error) {
      if (error instanceof RuntimeBudgetExhaustedError || error instanceof RuntimeStuckError) {
        this.endOnBudgetExhaustion(error);
      }
      throw error;
    }
  }

  private endOnBudgetExhaustion(error: RuntimeBudgetExhaustedError | RuntimeStuckError): void {
    const active = this.active;
    if (active === undefined) return;
    active.steering = closeSteeringQueue(active.steering, 'failed');
    this.publish(
      active,
      eventFor(
        active,
        'run.failed',
        { reason: { code: error.code, message: error.message } },
        this.dependencies.clock.now(),
      ),
    );
    this.completed = active;
    this.active = undefined;
  }

  private async dispatchWithinBudget(
    value: unknown,
    continuation: Continuation,
  ): Promise<ToolResult> {
    const active = this.active ?? this.requireCompletedReplay(value);
    active.controller.signal.throwIfAborted();
    const invocation = this.assertInvocation(value, active);
    const priorResult = active.dispatcher.snapshot.results[invocation.invocationId];
    const result = await active.dispatcher.dispatch(
      invocation,
      continuation,
      active.controller.signal,
      {
        onInvocationAdmitted: (admitted) => {
          this.publishBatch(active, [
            (staged) =>
              eventFor(
                staged,
                'tool.requested',
                {
                  // The whole invocation, not just its name. Without the
                  // arguments the panel can only say which tool ran, so a run
                  // reads as a list of "workspace.files · read" with no way to
                  // tell which file, or that anything changed between calls.
                  invocation: admitted,
                  invocationId: admitted.invocationId,
                  operation: admitted.operation,
                  toolName: admitted.toolName,
                },
                this.dependencies.clock.now(),
              ),
            (staged) =>
              eventFor(
                staged,
                'tool.started',
                { invocationId: admitted.invocationId },
                this.dependencies.clock.now(),
              ),
            (staged) =>
              eventFor(
                staged,
                'run.budget.updated',
                budgetPayload(staged),
                this.dependencies.clock.now(),
              ),
          ]);
        },
      },
    );
    if (priorResult !== undefined) return result;
    active.controller.signal.throwIfAborted();
    this.assertAuthoritativeResult(active, invocation.invocationId);
    this.assertCurrentEpochs(active.start.epochs);
    try {
      active.dispatcher.assertWithinBudget();
      this.publish(
        active,
        eventFor(
          active,
          'run.budget.updated',
          budgetPayload(active),
          this.dependencies.clock.now(),
        ),
      );
      this.assertAuthoritativeResult(active, invocation.invocationId);
      active.controller.signal.throwIfAborted();
      this.assertCurrentEpochs(active.start.epochs);
      await this.dependencies.transport.submitResult(
        active.start.runId,
        result,
        active.controller.signal,
      );
    } catch (error) {
      this.announceRefusal(active, result);
      throw error;
    }
    this.assertAuthoritativeResult(active, invocation.invocationId);
    active.controller.signal.throwIfAborted();
    this.assertCurrentEpochs(active.start.epochs);
    this.publish(active, runtimeEvent(active, invocation, result, this.dependencies.clock.now()));
    this.showDetail(invocation, result);
    active.dispatcher.throwIfStuck();
    const lifecycle = terminalSteeringLifecycle(result, continuation);
    if (lifecycle !== undefined) {
      active.steering = closeSteeringQueue(
        active.steering,
        lifecycle === 'blocked' ? 'failed' : lifecycle,
      );
      this.publish(
        active,
        eventFor(
          active,
          lifecycle === 'completed'
            ? 'run.completed'
            : lifecycle === 'cancelled'
              ? 'run.cancelled'
              : lifecycle === 'blocked'
                ? 'run.blocked'
                : 'run.failed',
          {},
          this.dependencies.clock.now(),
        ),
      );
      this.completed = active;
      this.active = undefined;
      try {
        await this.dependencies.transport.release?.(active.start.runId);
      } catch {
        // A durable binding may be retried and evicted later; terminal run truth is preserved.
      }
    }
    return result;
  }

  hasActiveRun = (): boolean => this.active !== undefined;

  /**
   * Stop the run. Cancelling when nothing is active is success, not an error.
   *
   * "Cancel" is a promise that nothing of the user's keeps running. It used to
   * throw when the local run had already ended — and because the coordinator
   * awaits this before telling the backend to stop, that throw skipped the
   * cancel POST entirely. The run the user was trying to stop was precisely the
   * one still alive on the server, holding the slot against their next prompt.
   * Cancelling twice, or after the run finished, now simply does nothing.
   */
  async cancel(): Promise<void> {
    const active = this.active;
    if (active === undefined) return;
    if (!active.controller.signal.aborted)
      active.controller.abort(new Error('Runtime run cancelled'));
    active.steering = closeSteeringQueue(active.steering, 'cancelled');
    this.publish(active, eventFor(active, 'run.cancelled', {}, this.dependencies.clock.now()));
    this.completed = active;
    this.active = undefined;
    await this.dependencies.transport.cancel(active.start.runId);
  }

  receiveSteering(value: unknown): SteeringQueueSnapshot {
    if (this.active === undefined && this.completed !== undefined) {
      throw new Error(`Steering queue is ${this.completed.steering.lifecycle}`);
    }
    const active = this.requireActive();
    active.controller.signal.throwIfAborted();
    this.assertCurrentEpochs(active.start.epochs);
    const message = steeringMessageSchema.parse(value);
    const nextSteering = receiveQueuedSteering(active.steering, message);
    if (nextSteering === active.steering) return active.steering;
    const rejectionReason =
      message.runId !== active.start.runId || !epochsMatch(message.epochs, active.start.epochs)
        ? 'stale-epochs'
        : undefined;
    this.publish(
      active,
      eventFor(
        active,
        rejectionReason === undefined ? 'run.steering.received' : 'run.steering.rejected',
        {
          ...(rejectionReason === undefined ? {} : { reason: rejectionReason }),
          sequence: message.sequence,
          steeringId: message.steeringId,
        },
        this.dependencies.clock.now(),
      ),
    );
    active.steering = nextSteering;
    return active.steering;
  }

  applySteering(steeringId: string, boundary: string): SteeringQueueSnapshot {
    const active = this.requireActive();
    active.controller.signal.throwIfAborted();
    this.assertCurrentEpochs(active.start.epochs);
    const acknowledged = acknowledgeSteering(active.steering, steeringId, boundary);
    this.assertCurrentEpochs(active.start.epochs);
    const nextSteering = applyQueuedSteering(acknowledged, steeringId, boundary);
    if (nextSteering === active.steering) return active.steering;
    const entry = nextSteering.entries.find(
      (candidate) => candidate.message.steeringId === steeringId,
    );
    if (entry === undefined) throw new Error(`Unknown steering message ${steeringId}`);
    this.publish(
      active,
      eventFor(
        active,
        'run.steering.applied',
        { sequence: entry.message.sequence, steeringId },
        this.dependencies.clock.now(),
      ),
    );
    active.steering = nextSteering;
    return active.steering;
  }

  beginModelTurn(repair = false, explicitTurnId?: string) {
    const active = this.requireActive();
    active.controller.signal.throwIfAborted();
    this.assertCurrentEpochs(active.start.epochs);
    const turnId = explicitTurnId ?? `${active.start.turnId}:model:${String(active.nextSequence)}`;
    const budget = active.dispatcher.recordModelLifecycle(repair, turnId);
    active.currentTurnId = turnId;
    this.publish(
      active,
      eventFor(active, 'model.turn.started', { turnId }, this.dependencies.clock.now(), turnId),
    );
    this.publish(
      active,
      eventFor(active, 'run.budget.updated', budgetPayload(active), this.dependencies.clock.now()),
    );
    return budget;
  }

  private assertInvocation(value: unknown, active: ActiveRuntimeRun): ToolInvocation {
    const candidate = parseToolInvocation(value);
    if (!epochsMatch(candidate.epochs, active.start.epochs))
      throw new Error('Runtime invocation epochs are stale');
    if (candidate.runId !== active.start.runId)
      throw new Error('Runtime invocation belongs to another run');
    if (candidate.turnId !== active.currentTurnId)
      throw new Error('Runtime invocation belongs to another turn');
    this.assertCurrentEpochs(active.start.epochs);
    return candidate;
  }

  private assertCurrentEpochs(epochs: ToolInvocation['epochs']): void {
    if (!epochsMatch(epochs, this.dependencies.currentEpochs())) {
      throw new Error('Runtime run epochs are stale');
    }
  }

  private assertAuthoritativeResult(active: ActiveRuntimeRun, invocationId: string): void {
    if (this.active !== active) throw new Error('Runtime active run changed before result commit');
    const terminalInvocationId = active.dispatcher.snapshot.terminalInvocationId;
    if (terminalInvocationId !== undefined && terminalInvocationId !== invocationId) {
      throw new Error('Runtime active run result lane is already terminal');
    }
  }

  private requireActive(): ActiveRuntimeRun {
    if (this.active === undefined) throw new Error('No runtime run is active');
    return this.active;
  }

  private requireCompletedReplay(value: unknown): ActiveRuntimeRun {
    const completed = this.completed;
    if (completed === undefined) throw new Error('No runtime run is active');
    const candidate = parseToolInvocation(value);
    if (candidate.runId !== completed.start.runId || candidate.turnId !== completed.currentTurnId) {
      throw new Error('No runtime run is active');
    }
    if (completed.controller.signal.aborted) return completed;
    if (completed.dispatcher.snapshot.results[candidate.invocationId] === undefined) {
      throw new Error('No runtime run is active');
    }
    return completed;
  }

  /** Showing output is never worth a run: the call already ran and was reported. */
  private showDetail(invocation: ToolInvocation, result: ToolResult): void {
    try {
      this.dependencies.onToolDetail?.(invocation, result);
    } catch {
      // The row simply has nothing to unfold.
    }
  }

  private publish(active: ActiveRuntimeRun, event: RuntimeEvent): void {
    this.publishBatch(active, [() => event]);
  }

  private publishBatch(
    active: ActiveRuntimeRun,
    factories: readonly ((staged: ActiveRuntimeRun) => RuntimeEvent)[],
  ): void {
    let staged = { ...active };
    const events: RuntimeEvent[] = [];
    for (const factory of factories) {
      const event = factory(staged);
      staged = {
        ...staged,
        nextSequence: staged.nextSequence + 1,
        snapshot: reduceResumableRuntimeEvent(staged.snapshot, event),
      };
      events.push(event);
    }
    const priorSnapshot = active.snapshot;
    const priorSequence = active.nextSequence;
    active.snapshot = staged.snapshot;
    active.nextSequence = staged.nextSequence;
    try {
      this.dependencies.eventSink.publishBatch(events);
    } catch (error) {
      active.snapshot = priorSnapshot;
      active.nextSequence = priorSequence;
      throw error;
    }
  }
}
