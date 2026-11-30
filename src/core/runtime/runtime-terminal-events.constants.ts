/**
 * The one list of events that end a run.
 *
 * The follow loop, the reducer, `isRuntimeRunEnded` and the headless runner all
 * read this list. They used to keep four copies, and the follow loop's copy
 * lacked `run.blocked`: a denied tool ended the run everywhere except in the
 * loop that was reading the stream, which then waited out the idle windows.
 *
 * `run.paused` is how the backend ends a run it refused for credit (HTTP 402).
 * There is no resume route, so it ends the run like a failure that carries the
 * credit reason; no client list had it, and the editor reopened the stream
 * forever.
 */
export const RUNTIME_TERMINAL_EVENT_TYPES = [
  'run.completed',
  'run.failed',
  'run.cancelled',
  'run.blocked',
  'run.paused',
] as const;

/**
 * The refusal every command gets once the backend has ended the run. The stream
 * holds the ending and its reason, so a client reads that instead of failing here.
 */
export const RUNTIME_RUN_ENDED_REFUSAL_PATTERN = /\bRUN_TERMINAL\b/u;

export type RuntimeTerminalEventType = (typeof RUNTIME_TERMINAL_EVENT_TYPES)[number];

/** The status the reducer records for each terminal event. */
export const RUNTIME_TERMINAL_STATUS_BY_EVENT: Readonly<
  Record<RuntimeTerminalEventType, 'blocked' | 'cancelled' | 'completed' | 'failed'>
> = {
  'run.blocked': 'blocked',
  'run.cancelled': 'cancelled',
  'run.completed': 'completed',
  'run.failed': 'failed',
  'run.paused': 'failed',
};
