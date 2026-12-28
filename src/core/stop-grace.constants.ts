// invariant(timeout): long enough for a cooperative run to clean up after Stop, short enough to feel stopped.
export const RUN_STOP_GRACE_MS = 5_000;
// invariant(timeout): one encrypted local file write; past this it is hung, not slow.
export const JOURNAL_SAVE_TIMEOUT_MS = 30_000;
export const JOURNAL_SAVE_TIMEOUT_MESSAGE = 'Saving the run journal timed out';
