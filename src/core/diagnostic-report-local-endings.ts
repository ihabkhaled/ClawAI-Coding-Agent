import type { LocalRunEnding, LocalRunEndingListener } from './diagnostic-report-signals.types';

/**
 * Run endings decided in this window: a stuck run, a spent budget, a dropped
 * connection. The state's event ledger belongs to the backend and never holds them.
 *
 * With nobody listening, which is the default, publishing does nothing. A
 * listener that throws is ignored: a report must never change how a run ends.
 */
class LocalRunEndings {
  private readonly listeners = new Set<LocalRunEndingListener>();

  publish(ending: LocalRunEnding): void {
    for (const listener of this.listeners) {
      try {
        listener(ending);
      } catch {
        // The run's own ending matters more than reporting it.
      }
    }
  }

  subscribe(listener: LocalRunEndingListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

export const localRunEndings = new LocalRunEndings();
