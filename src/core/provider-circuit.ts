import {
  PROVIDER_CIRCUIT_COOLDOWN_MS,
  PROVIDER_CIRCUIT_FAILURES,
  PROVIDER_CIRCUIT_WINDOW_MS,
} from './provider-circuit.constants';

import type { ProviderCircuit, ProviderCircuitEntry } from './provider-circuit.types';

const secondsOf = (ms: number): string => String(Math.ceil(ms / 1_000));

/** A run was not started, because every model it may use is on a paused provider. */
export class ProviderPausedError extends Error {
  constructor(
    readonly provider: string,
    readonly waitMs: number,
  ) {
    super(
      `${provider} has failed several times in a row and is paused for now. Try again in about ${secondsOf(waitMs)} seconds, or choose another model.`,
    );
    this.name = 'ProviderPausedError';
  }
}

/** The entry after one more failure at `at`. */
function afterFailure(entry: ProviderCircuitEntry | undefined, at: number): ProviderCircuitEntry {
  const recent = (entry?.failures ?? []).filter((time) => at - time < PROVIDER_CIRCUIT_WINDOW_MS);
  const failures = [...recent, at];
  const pausedUntil = entry?.pausedUntil;
  // A run that was already going when the pause began does not extend it.
  if (pausedUntil !== undefined && pausedUntil > at) return { failures, pausedUntil };
  // The first try after a pause is a probe: one failure is enough to pause again.
  const probeFailed = pausedUntil !== undefined && at - pausedUntil < PROVIDER_CIRCUIT_WINDOW_MS;
  return {
    failures,
    pausedUntil:
      probeFailed || failures.length >= PROVIDER_CIRCUIT_FAILURES
        ? at + PROVIDER_CIRCUIT_COOLDOWN_MS
        : undefined,
  };
}

/**
 * A circuit breaker per provider: after repeated transient failures within a
 * window the provider is left alone for a while, then tried again.
 *
 * In memory only, so a restart starts with every provider allowed.
 */
export function createProviderCircuit(now: () => number = Date.now): ProviderCircuit {
  const entries = new Map<string, ProviderCircuitEntry>();
  return {
    recordFailure: (provider) => {
      if (provider === undefined) return;
      const key = provider.toUpperCase();
      entries.set(key, afterFailure(entries.get(key), now()));
    },
    recordSuccess: (provider) => {
      if (provider !== undefined) entries.delete(provider.toUpperCase());
    },
    pausedForMs: (provider) => {
      if (provider === undefined) return 0;
      const until = entries.get(provider.toUpperCase())?.pausedUntil;
      return until === undefined ? 0 : Math.max(until - now(), 0);
    },
  };
}

/** The models whose provider may be tried now, in the same order. */
export function withoutPausedProviders<T extends { readonly provider?: string | undefined }>(
  models: readonly T[],
  circuit: ProviderCircuit,
): T[] {
  return models.filter((model) => circuit.pausedForMs(model.provider) === 0);
}

/** One per process: what one run or sub-agent learns about a provider helps the others. */
export const sharedProviderCircuit = createProviderCircuit();
