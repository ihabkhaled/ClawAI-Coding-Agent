/**
 * Stops the run the moment the request is stopped.
 *
 * The event stream waits for each tool before it looks at the signal again, so
 * a hung command kept a stopped run alive (and the next prompt queued) until
 * the window was reloaded. Returns the function that detaches the listener.
 */
export function cancelOnAbort(
  signal: AbortSignal,
  runtime: { cancel(): Promise<void> },
): () => void {
  const stop = (): void => void runtime.cancel().catch(() => undefined);
  signal.addEventListener('abort', stop, { once: true });
  return () => {
    signal.removeEventListener('abort', stop);
  };
}
