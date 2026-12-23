import { ProviderPausedError } from '../core/provider-circuit';
import {
  PROVIDER_RETRY_CONTINUATION_PROMPT,
  PROVIDER_RETRY_WAITS_MS,
} from '../core/provider-retry.constants';
import { isTransientProviderEnding } from '../sdk/agent-run-fallback';

import type { ProviderCircuit } from '../core/provider-circuit.types';
import type { RuntimeEvent } from '../core/runtime/runtime-protocol.schemas';
import type { ProviderRetryContext, RetryDependencies } from './runtime-studio-retry.types';

/** The same dependencies, with every event passed to `onEvent` in place of the panel. */
function listening<D extends RetryDependencies>(
  dependencies: D,
  onEvent: (event: RuntimeEvent) => void,
): D {
  return { ...dependencies, input: { ...dependencies.input, onEvent } };
}

/** `attempt`, with how each run ends on `provider` recorded in the circuit breaker. */
export function watchingProvider<D extends RetryDependencies>(
  attempt: (dependencies: D) => Promise<void>,
  provider: string | undefined,
  circuit: ProviderCircuit,
): (dependencies: D) => Promise<void> {
  return (dependencies) =>
    attempt(
      listening(dependencies, (event) => {
        if (isTransientProviderEnding(event)) circuit.recordFailure(provider);
        else if (event.type === 'run.completed') circuit.recordSuccess(provider);
        dependencies.input.onEvent(event);
      }),
    );
}

/** The error for a request whose every model is on a paused provider, in the user's language. */
export async function providerPausedError(provider: string, waitMs: number): Promise<Error> {
  // Loaded on demand so this stays importable outside the extension host (unit tests).
  try {
    const vscode = await import('vscode');
    return new Error(
      vscode.l10n.t(
        '{0} has failed several times in a row and is paused for now. Try again in about {1} seconds, or choose another model.',
        provider,
        String(Math.ceil(waitMs / 1_000)),
      ),
    );
  } catch {
    return new ProviderPausedError(provider, waitMs);
  }
}

/** A retry is a new run on the same thread, so it needs its own idempotency key. */
function retryOf<D extends RetryDependencies>(dependencies: D, task: string, retry: number): D {
  const { input } = dependencies;
  return {
    ...dependencies,
    input: {
      ...input,
      requestId: `${input.requestId}.retry${String(retry)}`,
      prompt: `${PROVIDER_RETRY_CONTINUATION_PROMPT}${task}`,
    },
  };
}

/** Shows the failure that was held back when its provider has just been paused; true when it did. */
function endedByPause(
  dependencies: RetryDependencies,
  context: ProviderRetryContext,
  held: RuntimeEvent,
): boolean {
  if (context.circuit.pausedForMs(context.provider) === 0) return false;
  const { input } = dependencies;
  input.onModelFallback?.({ from: context.model, to: context.model, reason: 'provider-paused' });
  input.onEvent(held);
  return true;
}

/**
 * Runs one model, and tries it again when its provider was briefly unavailable.
 *
 * The wait list bounds the retries; the last one's failure is shown as it is.
 * Only a `run.failed` with a transient code counts: a refused request, a spent
 * budget or credit, and a thrown error end the run at once. Stop works during
 * the wait, and a provider the circuit breaker paused is not waited for.
 */
export async function executeWithProviderRetry<D extends RetryDependencies>(
  dependencies: D,
  context: ProviderRetryContext,
  attempt: (dependencies: D) => Promise<void>,
): Promise<void> {
  const { input } = dependencies;
  let current = dependencies;
  for (const [index, waitMs] of PROVIDER_RETRY_WAITS_MS.entries()) {
    const ending: { held: RuntimeEvent | undefined } = { held: undefined };
    const { onEvent } = current.input;
    await attempt(
      listening(current, (event) => {
        if (isTransientProviderEnding(event)) ending.held = event;
        else onEvent(event);
      }),
    );
    if (ending.held === undefined) return;
    input.signal.throwIfAborted();
    if (endedByPause(dependencies, context, ending.held)) return;
    input.onModelFallback?.({ from: context.model, to: context.model, reason: 'provider-retry' });
    await context.wait(waitMs, input.signal);
    input.signal.throwIfAborted();
    // Another run may have found the provider still down while this one waited.
    if (endedByPause(dependencies, context, ending.held)) return;
    current = retryOf(dependencies, context.task, index + 1);
  }
  await attempt(current);
}
