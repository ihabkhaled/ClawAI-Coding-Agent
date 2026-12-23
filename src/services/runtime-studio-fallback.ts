import { parseFallbackModels } from '../core/fallback-model-list';
import { sharedProviderCircuit, withoutPausedProviders } from '../core/provider-circuit';
import { abortableSleep } from '../headless/retry-policy';
import {
  FALLBACK_CONTINUATION_PROMPT,
  RATE_LIMIT_FAILURE_PATTERN,
} from '../sdk/agent-sdk.constants';
import { isAccountWideLimit } from '../sdk/model-fallback';
import { failurePayloadCode, isFailureEnding } from '../sdk/runtime-failure';

import { codeOf, fallbackReasonFor, isFallbackText } from './runtime-studio-fallback-notice';
import {
  executeWithProviderRetry,
  providerPausedError,
  watchingProvider,
} from './runtime-studio-retry';

import type { ProviderCircuit } from '../core/provider-circuit.types';
import type { RuntimeEvent } from '../core/runtime/runtime-protocol.schemas';
import type { RetryWait } from './runtime-studio-retry.types';
import type { ModelFallbackReason, RuntimeStudioInput } from './runtime-studio.types';

/** The part of the execution dependencies the fallback reads and replaces. */
interface FallbackDependencies {
  readonly input: RuntimeStudioInput;
  readonly configuration: () => { readonly fallbackModels?: readonly string[] | undefined };
}

interface StudioModel {
  readonly provider?: string | undefined;
  readonly model?: string | undefined;
}

interface ChainEntry {
  readonly choice: StudioModel;
  readonly index: number;
  readonly last: boolean;
  readonly onLimited: (reason: ModelFallbackReason) => void;
  readonly wait: RetryWait;
  readonly circuit: ProviderCircuit;
}

/** The model a run is on, named `provider/model`; `AUTO` when the router chose. */
export function studioModelLabel(choice: StudioModel): string {
  return `${choice.provider ?? 'AUTO'}/${choice.model ?? 'AUTO'}`;
}

/** A backend refusal that is a 429 or names a spent-credit code, as the extension's own client reports it. */
export function isStudioRateLimit(error: unknown): boolean {
  return (
    error instanceof Error &&
    error.name === 'BackendRequestError' &&
    !isAccountWideLimit(codeOf(error.message)) &&
    ((error as { status?: unknown }).status === 429 || isFallbackText(error.message))
  );
}

/** A failed or credit-paused run whose reason says the model was rate limited, or whose code is a credit refusal. */
export function isRateLimitedFailure(event: RuntimeEvent): boolean {
  const code = failurePayloadCode(event.payload);
  return (
    isFailureEnding(event.type) &&
    !isAccountWideLimit(code) &&
    (RATE_LIMIT_FAILURE_PATTERN.test(JSON.stringify(event.payload)) || isFallbackText(code ?? ''))
  );
}

/** The primary model then each configured fallback, each once, with the primary's provider as the default. */
export function studioModelChain(
  primary: StudioModel,
  configured: readonly string[] | undefined,
): StudioModel[] {
  const chain: StudioModel[] = [primary];
  const seen = new Set([studioModelLabel(primary)]);
  for (const entry of parseFallbackModels(configured)) {
    const choice = { provider: entry.provider ?? primary.provider, model: entry.model };
    const label = studioModelLabel(choice);
    if (seen.has(label)) continue;
    seen.add(label);
    chain.push(choice);
  }
  return chain;
}

/** The dependencies for the `index`th model of the chain. */
function dependenciesFor<D extends FallbackDependencies>(
  dependencies: D,
  choice: StudioModel,
  index: number,
  onRateLimited: ((reason: ModelFallbackReason) => void) | undefined,
): D {
  const { input } = dependencies;
  return {
    ...dependencies,
    input: {
      ...input,
      ...(choice.provider === undefined ? {} : { provider: choice.provider }),
      ...(choice.model === undefined ? {} : { model: choice.model }),
      ...(index === 0
        ? {}
        : {
            // A fallback is a different request: it must not collapse onto the
            // refused one through the idempotency key.
            requestId: `${input.requestId}.fallback${String(index)}`,
            prompt: `${FALLBACK_CONTINUATION_PROMPT}${input.prompt}`,
          }),
      onEvent: (event) => {
        // The rate-limited ending is not shown while a fallback can take over.
        if (onRateLimited !== undefined && isRateLimitedFailure(event)) {
          onRateLimited(fallbackReasonFor(failurePayloadCode(event.payload) ?? ''));
          return;
        }
        input.onEvent(event);
      },
    },
  };
}

/**
 * One model of the chain. The last has nowhere to switch to, so a briefly
 * unavailable provider is waited out there.
 */
function attemptChainEntry<D extends FallbackDependencies>(
  dependencies: D,
  entry: ChainEntry,
  attempt: (dependencies: D) => Promise<void>,
): Promise<void> {
  const { choice, index, last, onLimited, wait, circuit } = entry;
  const { provider } = choice;
  const watched = watchingProvider(attempt, provider, circuit);
  const onModel = dependenciesFor(dependencies, choice, index, last ? undefined : onLimited);
  if (!last) return watched(onModel);
  const model = studioModelLabel(choice);
  const context = { task: dependencies.input.prompt, model, provider, circuit, wait };
  return executeWithProviderRetry(onModel, context, watched);
}

/** The chain without models on a provider the circuit breaker paused; throws when none is left. */
async function availableChain(
  chain: readonly StudioModel[],
  input: RuntimeStudioInput,
  circuit: ProviderCircuit,
): Promise<StudioModel[]> {
  const available = withoutPausedProviders(chain, circuit);
  const [primary] = chain;
  const [first] = available;
  if (primary === undefined || first === primary) return available;
  const provider = primary.provider ?? '';
  if (first === undefined) throw await providerPausedError(provider, circuit.pausedForMs(provider));
  input.onModelFallback?.({
    from: studioModelLabel(primary),
    to: studioModelLabel(first),
    reason: 'provider-paused',
  });
  return available;
}

/** Tells the observer the walk moved on from one model to the next. */
function announceFallback(
  input: FallbackDependencies['input'],
  previous: StudioModel | undefined,
  choice: StudioModel,
  reason: ModelFallbackReason,
): void {
  if (previous === undefined) return;
  input.onModelFallback?.({
    from: studioModelLabel(previous),
    to: studioModelLabel(choice),
    reason,
  });
}

/**
 * Runs one request, moving to the next `clawAI.fallbackModels` entry when the
 * model stays rate limited, at the start or in the middle of the run.
 *
 * The continuation is a new run on the same thread, told to check the workspace
 * and carry on, so nothing already done is repeated blindly. Each model is used
 * once, and the walk stops at once on a cancel. With no fallback configured a
 * refusal ends the run with the original error. The last model of the list is
 * also retried when only its provider was briefly unavailable. A model whose
 * provider keeps failing is skipped until the circuit breaker's pause is over.
 * `attempt` is the whole single-model execution.
 */
export async function executeWithModelFallback<D extends FallbackDependencies>(
  dependencies: D,
  attempt: (dependencies: D) => Promise<void>,
  wait: RetryWait = abortableSleep,
  circuit: ProviderCircuit = sharedProviderCircuit,
): Promise<void> {
  const { input } = dependencies;
  const configured = studioModelChain(input, dependencies.configuration().fallbackModels);
  const chain = await availableChain(configured, input, circuit);
  let lastReason: ModelFallbackReason = 'rate-limit';
  for (const [index, choice] of chain.entries()) {
    const last = index === chain.length - 1;
    let limited = false;
    let reason: ModelFallbackReason = 'rate-limit';
    announceFallback(input, chain[index - 1], choice, lastReason);
    const onLimited = (why: ModelFallbackReason): void => {
      limited = true;
      reason = why;
    };
    try {
      const entry = { choice, index, last, onLimited, wait, circuit };
      await attemptChainEntry(dependencies, entry, attempt);
    } catch (error) {
      if (last || input.signal.aborted || !isStudioRateLimit(error)) throw error;
      limited = true;
      reason = fallbackReasonFor(error instanceof Error ? error.message : '');
    }
    lastReason = reason;
    if (!limited || input.signal.aborted) return;
  }
}
