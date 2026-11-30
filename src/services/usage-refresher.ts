import { USAGE_AFTER_RUN_DELAY_MS, USAGE_FOCUS_MIN_INTERVAL_MS } from './usage-refresher.constants';

import type { ExtensionState } from '../core/extension-state';

/**
 * When the usage numbers are fetched again: after a run ends (any way it ends,
 * including a refusal), and when the window gets focus, which is when a person
 * comes back from using the web app. A run ending is seen as the queue's active
 * count falling. Failures are silent: the last numbers stay.
 */
export class UsageRefresher {
  private pending: ReturnType<typeof setTimeout> | undefined;
  private lastAt: number | undefined;
  private active = 0;
  private readonly unsubscribe: () => void;

  constructor(
    state: ExtensionState,
    private readonly refresh: () => Promise<void>,
  ) {
    this.unsubscribe = state.subscribe((snapshot) => {
      const active = snapshot.generationQueue.active.length;
      const ended = active < this.active;
      this.active = active;
      if (ended) this.afterRun();
    });
  }

  onFocus(): void {
    if (this.lastAt !== undefined && Date.now() - this.lastAt < USAGE_FOCUS_MIN_INTERVAL_MS) return;
    this.run();
  }

  dispose(): void {
    this.unsubscribe();
    if (this.pending !== undefined) clearTimeout(this.pending);
    this.pending = undefined;
  }

  /** Several runs ending together are one fetch. */
  private afterRun(): void {
    if (this.pending !== undefined) return;
    this.pending = setTimeout(() => {
      this.pending = undefined;
      this.run();
    }, USAGE_AFTER_RUN_DELAY_MS);
    this.pending.unref();
  }

  private run(): void {
    this.lastAt = Date.now();
    void this.refresh().catch(() => undefined);
  }
}
