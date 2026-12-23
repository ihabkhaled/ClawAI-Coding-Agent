import {
  ProviderPausedError,
  sharedProviderCircuit,
  withoutPausedProviders,
} from '../core/provider-circuit';
import {
  PROVIDER_RETRY_CODE_PATTERN,
  PROVIDER_RETRY_CONTINUATION_PROMPT,
  PROVIDER_RETRY_WAITS_MS,
} from '../core/provider-retry.constants';
import { abortableSleep } from '../headless/retry-policy';

import { FALLBACK_CONTINUATION_PROMPT } from './agent-sdk.constants';
import {
  fallbacksAfter,
  isRateLimitFailure,
  modelLabel,
  resolvedFallbacks,
} from './model-fallback';
import { failurePayloadCode } from './runtime-failure';

import type { ProviderCircuit } from '../core/provider-circuit.types';
import type {
  AttemptInput,
  AttemptOutcome,
  AttemptProgress,
  AttemptStep,
  FallbackConfig,
} from './agent-run-fallback.types';
import type { AgentRunResult } from './agent-sdk.types';

export type { AttemptInput, AttemptOutcome, AttemptProgress } from './agent-run-fallback.types';

type Attempt = (input: AttemptInput) => Promise<AttemptOutcome>;

interface RunEnding {
  readonly type: string;
  readonly payload?: unknown;
}

/** The code of a `run.failed` that says nothing about the request: only the provider was down. */
function transientCode(event: RunEnding): string | undefined {
  const code = event.type === 'run.failed' ? failurePayloadCode(event.payload) : undefined;
  return code !== undefined && PROVIDER_RETRY_CODE_PATTERN.test(code) ? code : undefined;
}

/** Whether the run ended only because its provider was down for a moment. */
export function isTransientProviderEnding(event: RunEnding): boolean {
  return transientCode(event) !== undefined;
}

/** The attempt's outcome, or the rate limit it threw; any other error is final. */
async function settled(
  attempt: Attempt,
  input: AttemptInput,
): Promise<{ outcome: AttemptOutcome | undefined; failure?: unknown }> {
  try {
    return { outcome: await attempt(input) };
  } catch (error) {
    if (!isRateLimitFailure(error)) throw error;
    return { outcome: undefined, failure: error };
  }
}

/** Tells the circuit breaker how a run ended on `provider`. */
function recordEnding(circuit: ProviderCircuit, provider: string, outcome: AttemptOutcome): void {
  if (outcome.held !== undefined && isTransientProviderEnding(outcome.held)) {
    circuit.recordFailure(provider);
  } else if (outcome.report.terminalEvent === 'run.completed') {
    circuit.recordSuccess(provider);
  }
}

/** The primary, or the first fallback whose provider is not paused; throws when all are. */
function firstStep(
  config: FallbackConfig,
  progress: AttemptProgress,
  circuit: ProviderCircuit,
): AttemptStep {
  const { primary, prompt } = config;
  const waitMs = circuit.pausedForMs(primary.provider);
  const [target, ...candidates] = withoutPausedProviders([primary, ...progress.rest], circuit);
  if (target === undefined) throw new ProviderPausedError(primary.provider, waitMs);
  if (waitMs > 0) {
    config.onProviderPaused?.({ provider: primary.provider, waitMs });
    config.onModelFallback?.({ from: modelLabel(primary), to: modelLabel(target) });
  }
  return { target, candidates, prompt };
}

/** The next model takes over, when one is left on a provider that is not paused. */
function nextModelStep(
  config: FallbackConfig,
  progress: AttemptProgress,
  circuit: ProviderCircuit,
): AttemptStep | undefined {
  const available = withoutPausedProviders(progress.rest, circuit);
  const target = available[0];
  if (target === undefined) return undefined;
  config.onModelFallback?.({ from: modelLabel(progress.used), to: modelLabel(target) });
  return {
    target,
    candidates: fallbacksAfter(target, available),
    prompt: `${FALLBACK_CONTINUATION_PROMPT}${config.prompt}`,
  };
}

/** True, and said to the caller, when the provider the run is on has been paused. */
function pausedNow(config: FallbackConfig, provider: string, circuit: ProviderCircuit): boolean {
  const waitMs = circuit.pausedForMs(provider);
  if (waitMs === 0) return false;
  config.onProviderPaused?.({ provider, waitMs });
  return true;
}

/**
 * Waits for a provider that was briefly down, then hands the same model the
 * task again. Nothing when the failure is of another kind, the retries are used
 * up, the wait does not fit in the deadline, or the provider is paused.
 */
async function sameModelStep(
  config: FallbackConfig,
  state: {
    readonly progress: AttemptProgress;
    readonly circuit: ProviderCircuit;
    readonly held: AttemptOutcome['held'];
    readonly retries: number;
    readonly timeLeftMs: () => number;
  },
): Promise<AttemptStep | undefined> {
  const { progress, circuit, held, retries } = state;
  const code = held === undefined ? undefined : transientCode(held);
  if (code === undefined) return undefined;
  const { provider } = progress.used;
  const waitMs = PROVIDER_RETRY_WAITS_MS[retries];
  if (pausedNow(config, provider, circuit)) return undefined;
  if (waitMs === undefined || waitMs >= state.timeLeftMs()) return undefined;
  config.onProviderRetry?.({ attempt: retries + 1, waitMs, code });
  await (config.sleep ?? abortableSleep)(waitMs, config.signal);
  // Another run may have found the provider still down while this one waited.
  if (config.signal?.aborted === true || pausedNow(config, provider, circuit)) return undefined;
  return {
    target: progress.used,
    candidates: [...progress.rest],
    prompt: `${PROVIDER_RETRY_CONTINUATION_PROMPT}${config.prompt}`,
  };
}

/** The result of a run nothing took over: its held-back ending is shown now, unless the caller cancelled. */
function endedResult(
  config: FallbackConfig,
  outcome: AttemptOutcome,
  toolCalls: number,
): AgentRunResult {
  const ids = { runId: outcome.runId, threadId: outcome.threadId };
  if (outcome.held !== undefined) {
    if (config.signal?.aborted === true) return { outcome: 'cancelled', toolCalls, ...ids };
    config.onHeldEnding?.(outcome.held);
  }
  return { ...outcome.report, toolCalls, ...ids };
}

/**
 * Drives a run across the model list: the start, a model that is rate limited in
 * the middle of the run, and a provider that is briefly down.
 *
 * An attempt that ends on a 429 (an exhausted `RuntimeRateLimitedError`, or a
 * `run.failed` that says so) is continued on the next model as a new run on the
 * same thread, told to check the workspace and carry on. It continues only while
 * a fallback is left, the caller has not cancelled, and the deadline has time
 * in it; each model is used once, so the walk is bounded by the list.
 *
 * With no fallback left, a run its provider cut off for a moment is tried again
 * on the same model after each of `PROVIDER_RETRY_WAITS_MS`. Any other failure is
 * the caller's at once. A provider that keeps failing is paused by the circuit
 * breaker: its models are skipped, and it is not waited for.
 */
export async function runWithFallbacks(
  config: FallbackConfig,
  attempt: Attempt,
): Promise<AgentRunResult> {
  const begun = config.now();
  const timeLeftMs = (): number => Math.max(config.deadlineMs - (config.now() - begun), 0);
  const circuit = config.circuit ?? sharedProviderCircuit;
  const progress: AttemptProgress = {
    used: config.primary,
    rest: resolvedFallbacks(config.primary, config.fallbacks),
  };
  let step = firstStep(config, progress, circuit);
  let toolCalls = 0;
  let retries = 0;
  for (;;) {
    const { outcome, failure } = await settled(attempt, { ...step, timeLeftMs, progress });
    if (outcome !== undefined) {
      toolCalls += outcome.report.toolCalls;
      recordEnding(circuit, progress.used.provider, outcome);
      if (!outcome.swallowed) return endedResult(config, outcome, toolCalls);
    }
    const mayGoOn = config.signal?.aborted !== true && timeLeftMs() > 0;
    const next = mayGoOn ? nextModelStep(config, progress, circuit) : undefined;
    if (next !== undefined) {
      step = next;
      retries = 0;
      continue;
    }
    if (outcome === undefined) throw failure;
    const { held } = outcome;
    const again = mayGoOn
      ? await sameModelStep(config, { progress, circuit, held, retries, timeLeftMs })
      : undefined;
    if (again === undefined) return endedResult(config, outcome, toolCalls);
    step = again;
    retries += 1;
  }
}
