import { PROVIDER_RETRY_WAITS_MS } from './provider-retry.constants';

/**
 * Transient failures of one provider, with no success in between, after which it
 * is paused. One more than a single run can produce (the first try and each
 * retry), so one unlucky run never pauses a provider.
 */
export const PROVIDER_CIRCUIT_FAILURES = PROVIDER_RETRY_WAITS_MS.length + 2;

/** Failures further back than this no longer count. */
export const PROVIDER_CIRCUIT_WINDOW_MS = 600_000;

/** How long a paused provider is left alone. */
export const PROVIDER_CIRCUIT_COOLDOWN_MS = 180_000;
