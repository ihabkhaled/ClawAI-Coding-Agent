/**
 * How long startup recovery waits for the server to accept a cancel. The client
 * retries a command for up to two minutes; recovery of the next run must not
 * wait that long, and the cancel keeps trying after this.
 */
export const ORPHAN_RUN_CANCEL_WAIT_MS = 10_000;
