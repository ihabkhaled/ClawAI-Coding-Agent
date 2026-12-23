export type AppliedListener<T> = (value: T) => Promise<void> | void;

/**
 * Tells listeners about a write that has just reached the workspace.
 *
 * The writer waits for them, so a listener can read the files before the next
 * write. One that fails is ignored: the write already happened, and a watcher
 * must never turn it into a failure.
 */
export class AppliedFeed<T> {
  private readonly listeners = new Set<AppliedListener<T>>();

  subscribe(listener: AppliedListener<T>): { dispose(): void } {
    this.listeners.add(listener);
    return { dispose: () => this.listeners.delete(listener) };
  }

  async announce(value: T): Promise<void> {
    await Promise.allSettled([...this.listeners].map(async (listener) => listener(value)));
  }
}
