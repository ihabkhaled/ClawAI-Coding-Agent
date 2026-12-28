import { raceAbort } from '../core/abort-race';

/**
 * Starts a run without letting a slow start outlive Stop. A run the server
 * admits after the user stopped waiting is cancelled, so it holds no slot.
 */
export async function startUnlessStopped<T>(
  start: () => Promise<T>,
  cancel: () => Promise<void>,
  signal: AbortSignal,
): Promise<T> {
  const starting = start();
  try {
    return await raceAbort(starting, signal);
  } catch (error: unknown) {
    if (signal.aborted) void starting.then(cancel).catch(() => undefined);
    throw error;
  }
}
