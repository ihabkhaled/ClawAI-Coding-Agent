import { failurePayloadCode } from '../sdk/runtime-failure';

import {
  PROVIDER_RETRY_CODE_PATTERN,
  PROVIDER_RETRY_CONTINUATION_PROMPT,
  PROVIDER_RETRY_WAITS_MS,
} from './runtime-studio-retry.constants';

import type { RuntimeEvent } from '../core/runtime/runtime-protocol.schemas';
import type { ProviderRetryContext, RetryDependencies } from './runtime-studio-retry.types';

/** A `run.failed` that says nothing about the request: only the provider was down. */
export function isTransientProviderFailure(event: RuntimeEvent): boolean {
  return (
    event.type === 'run.failed' &&
    PROVIDER_RETRY_CODE_PATTERN.test(failurePayloadCode(event.payload) ?? '')
  );
}

/** The same dependencies, with a transient ending held back from the panel. */
function holdingTransientEnd<D extends RetryDependencies>(dependencies: D, onHeld: () => void): D {
  const { input } = dependencies;
  return {
    ...dependencies,
    input: {
      ...input,
      onEvent: (event) => {
        if (isTransientProviderFailure(event)) {
          onHeld();
          return;
        }
        input.onEvent(event);
      },
    },
  };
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

/**
 * Runs one model, and tries it again when its provider was briefly unavailable.
 *
 * The wait list bounds the retries; the last one's failure is shown as it is.
 * Only a `run.failed` with a transient code counts: a refused request, a spent
 * budget or credit, and a thrown error end the run at once. Stop works during
 * the wait.
 */
export async function executeWithProviderRetry<D extends RetryDependencies>(
  dependencies: D,
  context: ProviderRetryContext,
  attempt: (dependencies: D) => Promise<void>,
): Promise<void> {
  const { input } = dependencies;
  let current = dependencies;
  for (const [index, waitMs] of PROVIDER_RETRY_WAITS_MS.entries()) {
    const ending = { held: false };
    await attempt(
      holdingTransientEnd(current, () => {
        ending.held = true;
      }),
    );
    if (!ending.held) return;
    input.signal.throwIfAborted();
    input.onModelFallback?.({ from: context.model, to: context.model, reason: 'provider-retry' });
    await context.wait(waitMs, input.signal);
    input.signal.throwIfAborted();
    current = retryOf(dependencies, context.task, index + 1);
  }
  await attempt(current);
}
