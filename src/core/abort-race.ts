/**
 * Waits for `operation`, but gives up `graceMs` after `signal` aborts.
 * For work that may ignore the signal: it is abandoned, not ended.
 */
export function raceAbort<T>(operation: Promise<T>, signal: AbortSignal, graceMs = 0): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let timer: NodeJS.Timeout | undefined;
    const giveUp = (): void => {
      const reason: unknown = signal.reason;
      reject(reason instanceof Error ? reason : new Error('The request was stopped'));
    };
    const onAbort = (): void => {
      if (graceMs <= 0) giveUp();
      else timer = setTimeout(giveUp, graceMs);
    };
    const release = (): void => {
      signal.removeEventListener('abort', onAbort);
      clearTimeout(timer);
    };
    operation.then(resolve, reject);
    void operation.then(release, release);
    if (signal.aborted) onAbort();
    else signal.addEventListener('abort', onAbort, { once: true });
  });
}

/** Rejects with `message` when `operation` has not settled within `timeoutMs`. */
export function withTimeout<T>(
  operation: Promise<T>,
  timeoutMs: number,
  message: string,
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const expired = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(message));
    }, timeoutMs);
  });
  return Promise.race([operation, expired]).finally(() => {
    clearTimeout(timer);
  });
}
