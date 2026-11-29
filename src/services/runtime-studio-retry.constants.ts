/**
 * The platform's codes for a provider that had a bad moment: the same request
 * can succeed later. The server has already retried it within seconds, so the
 * waits here are longer.
 */
export const PROVIDER_RETRY_CODE_PATTERN =
  /^(?:CLOUD_PROVIDER_UNAVAILABLE|CLOUD_PROVIDER_EMPTY_RESPONSE)$/u;

/** One entry per retry, so the length is the bound. */
export const PROVIDER_RETRY_WAITS_MS: readonly number[] = [15_000, 60_000];

/** What the model is told when it takes up a task again after such a failure. */
export const PROVIDER_RETRY_CONTINUATION_PROMPT =
  'Your previous attempt at the task below was cut off because the model provider was temporarily unavailable. ' +
  'Earlier messages and tool results are in this thread. Check the current state of the workspace, ' +
  'do not repeat steps that already succeeded, and carry on until the task is done.\n\nTask:\n';
