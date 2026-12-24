export const DEFAULT_CONCURRENT_RUNS = 2;
export const MIN_CONCURRENT_RUNS = 1;
// invariant(protocol): the server accepts at most eight simultaneous runs per client.
export const MAX_CONCURRENT_RUNS = 8;

/**
 * How many Runtime V2 runs may be active at once.
 *
 * The user's setting is clamped to 1..8 (a non-integer falls back to 2), then
 * capped by what the server announced it allows, when that is known.
 */
export function effectiveRunLimit(setting: unknown, negotiated?: number): number {
  const wanted =
    typeof setting === 'number' && Number.isInteger(setting)
      ? Math.min(MAX_CONCURRENT_RUNS, Math.max(MIN_CONCURRENT_RUNS, setting))
      : DEFAULT_CONCURRENT_RUNS;
  if (negotiated === undefined || !Number.isInteger(negotiated) || negotiated < 1) {
    return wanted;
  }
  return Math.min(wanted, negotiated);
}
