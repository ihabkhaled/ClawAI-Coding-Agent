import { isRuntimeRunEnded } from '../core/runtime/runtime-event-reducer';
import { RUNTIME_BUDGET_EXHAUSTED_CODE } from '../core/runtime/runtime-run-state.constants';
import { failurePayloadCode } from '../sdk/runtime-failure';

import { announceLifecycleEvent } from './lifecycle-announce';

import type { InterruptReason } from '../core/lifecycle-hook-events.types';
import type { RuntimeEvent } from '../core/runtime/runtime-protocol.schemas';
import type { LifecycleEventPort } from './lifecycle-hook.types';
import type { ModelFallbackInfo } from './runtime-studio.types';

type RunEnding = InterruptReason | 'completed';

function endingOf(event: RuntimeEvent): RunEnding {
  if (event.type === 'run.completed') return 'completed';
  if (event.type === 'run.cancelled') return 'user';
  if (event.type === 'run.blocked') return 'blocked';
  // The backend pauses a run only to refuse it for credit.
  if (event.type === 'run.paused') return 'budget';
  return failurePayloadCode(event.payload) === RUNTIME_BUDGET_EXHAUSTED_CODE ? 'budget' : 'error';
}

/**
 * Watches one queued request for the moments hooks are told about: a fallback
 * to another model, and an ending that was not a completion.
 *
 * It reads the events the panel is shown rather than the state ledger, because
 * a run stopped from this side never writes its ending there.
 */
export class RunLifecycleWatch {
  private ending: RunEnding | undefined;
  private hasStarted = false;
  private hasFinished = false;

  constructor(
    private readonly hooks: LifecycleEventPort | undefined,
    private readonly signal: AbortSignal,
  ) {}

  event(event: RuntimeEvent): void {
    if (isRuntimeRunEnded(event.type)) this.ending = endingOf(event);
  }

  modelFallback(info: ModelFallbackInfo): void {
    // A provider retry stays on the same model, so nothing was switched.
    if (this.hooks === undefined || info.reason === 'provider-retry') return;
    if (info.from === info.to) return;
    announceLifecycleEvent(this.hooks, {
      event: 'model-switch',
      from: info.from,
      to: info.to,
      reason: info.reason ?? 'rate-limit',
    });
  }

  /** The request is about to do its work. Tells the hooks once, without waiting. */
  started(): void {
    if (this.hooks === undefined || this.hasStarted) return;
    this.hasStarted = true;
    announceLifecycleEvent(this.hooks, { event: 'run-start' });
  }

  /**
   * The request is over; `threw` when it ended by throwing.
   *
   * Only the first call counts. A completed run is told as `run-end` alone,
   * any other ending is an `interrupt` first. Neither is ever waited for.
   */
  finished(threw: boolean): void {
    if (this.hasFinished) return;
    this.hasFinished = true;
    if (this.hooks === undefined) return;
    const reason = this.interruptReason(threw);
    if (reason !== undefined) announceLifecycleEvent(this.hooks, { event: 'interrupt', reason });
    if (this.hasStarted) announceLifecycleEvent(this.hooks, { event: 'run-end' });
  }

  private interruptReason(threw: boolean): InterruptReason | undefined {
    if (this.ending === 'completed') return undefined;
    if (this.signal.aborted) return 'user';
    return this.ending ?? (threw ? 'error' : undefined);
  }
}
