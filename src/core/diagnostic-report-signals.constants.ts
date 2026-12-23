/** A platform code: capitals, digits and underscores. Anything else could be free text. */
export const DIAGNOSTIC_CODE_PATTERN = /^[A-Z][A-Z0-9_]{2,63}$/u;

/** Sent when the real code is missing or does not have the shape of one. */
export const UNKNOWN_DIAGNOSTIC_CODE = 'UNKNOWN';

/** The code the runtime gives a tool call whose arguments do not fit the tool's schema. */
export const TOOL_ARGUMENTS_INVALID_CODE = 'TOOL_ARGUMENTS_INVALID';

/** Failure codes that mean the run stopped making progress. */
export const DIAGNOSTIC_STALL_CODES: readonly string[] = [
  'RUNTIME_STREAM_IDLE',
  'RUNTIME_RUN_STUCK',
];

/** Provider failures the editor retries by itself; the last one means the retries ran out. */
export const DIAGNOSTIC_PROVIDER_RETRY_CODES: readonly string[] = [
  'CLOUD_PROVIDER_UNAVAILABLE',
  'CLOUD_PROVIDER_EMPTY_RESPONSE',
];

/** Tries of one task when a provider is down: the first, then one per retry wait. */
export const DIAGNOSTIC_PROVIDER_ATTEMPTS = 3;

/** Two provider failures further apart than this belong to different tasks. */
export const DIAGNOSTIC_RETRY_WINDOW_MS = 30 * 60_000;

/** Runs remembered so one failure is never reported twice. */
export const MAX_TRACKED_DIAGNOSTIC_RUNS = 256;
