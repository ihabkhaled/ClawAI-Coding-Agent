import { BackendRequestError } from '../backend/backend-errors';
import {
  buildDiagnosticBatch,
  buildDiagnosticEvent,
  exampleDiagnosticBatch,
} from '../core/diagnostic-report-event';
import { DIAGNOSTIC_BATCH_EVENTS } from '../core/diagnostic-report-event.constants';
import { localRunEndings } from '../core/diagnostic-report-local-endings';
import { DiagnosticReportTracker } from '../core/diagnostic-report-tracker';
import { signWithInstallationKey } from '../infrastructure/installation-key';

import {
  DIAGNOSTIC_BAD_BATCH_STATUSES,
  DIAGNOSTIC_FLUSH_INTERVAL_MS,
  DIAGNOSTIC_MAX_BACKOFF_MS,
} from './diagnostic-report-service.constants';

import type { IncidentSigner } from '../backend/incident-client.types';
import type { DiagnosticEvent, DiagnosticFact } from '../core/diagnostic-report-event.types';
import type { InstallationKey } from '../infrastructure/installation-key.types';
import type {
  DiagnosticPreview,
  DiagnosticReportDependencies,
} from './diagnostic-report-service.types';

interface RunningReports {
  readonly tracker: DiagnosticReportTracker;
  /** Aborted when reports stop, so a send in progress ends with them. */
  readonly signal: AbortSignal;
  readonly stop: () => void;
}

function signerFor(key: InstallationKey): IncidentSigner {
  return {
    installationId: key.installationId,
    publicKey: key.publicKey,
    sign: (text) => signWithInstallationKey(key, text),
  };
}

/** A failure that may pass by itself: no connection, a timeout, a limit, a server error. */
function mayPass(status: number): boolean {
  return status === 0 || status === 408 || status === 429 || status >= 500;
}

/**
 * Opt-in failure reports: watches runs, queues typed facts on disk and sends
 * them in the background.
 *
 * Nothing here is awaited by a run and nothing here throws into one. While the
 * user has not agreed there is no watcher, no timer, no key and no file.
 */
export class DiagnosticReportService {
  private running: RunningReports | undefined;
  private flushing = false;
  /** The server refused this window; it is not asked again until the window reloads. */
  private refused = false;
  private logged = false;
  private failures = 0;
  private nextAttemptAt = 0;
  private sequence = 0;
  private disposed = false;

  constructor(private readonly dependencies: DiagnosticReportDependencies) {}

  /** Starts or stops to match the consent and the posture. Call it when any of them changes. */
  refresh(): void {
    if (this.disposed) return;
    const active = this.permitted();
    if (active && this.running === undefined) this.running = this.start();
    if (!active) this.stop();
  }

  /** Sends what is waiting. Never rejects. */
  async flush(): Promise<void> {
    if (this.flushing || this.refused || this.dependencies.now() < this.nextAttemptAt) return;
    const scope = this.dependencies.scope();
    const running = this.running;
    if (running === undefined || scope === undefined || !this.permitted()) return;
    this.flushing = true;
    try {
      await this.queueCounts(running.tracker, scope);
      await this.sendWaiting(scope, running.signal);
      this.failures = 0;
    } catch (error: unknown) {
      // Stopped by the user, not refused by the server.
      if (!running.signal.aborted) this.sendFailed(error);
    } finally {
      this.flushing = false;
    }
  }

  /** The exact body of the next send, or an example when nothing is waiting. */
  async preview(): Promise<DiagnosticPreview> {
    const scope = this.permitted() ? this.dependencies.scope() : undefined;
    if (scope !== undefined) {
      const events = await this.waiting(scope);
      if (events.length > 0) {
        const key = await this.dependencies.keys.loadOrCreate(scope);
        return { batch: buildDiagnosticBatch(key.installationId, events), example: false };
      }
    }
    const { extensionVersion, platform, now } = this.dependencies;
    const observedAt = new Date(now()).toISOString();
    return {
      batch: exampleDiagnosticBatch({ extensionVersion, platform, observedAt }),
      example: true,
    };
  }

  /** Deletes the waiting reports of this machine. */
  async clearWaiting(): Promise<void> {
    await this.dependencies.queue.clear();
  }

  /** After the user turned reports off: no waiting report, no key here, no usable key there. */
  async withdraw(): Promise<void> {
    this.stop();
    await this.clearWaiting();
    const scope = this.dependencies.scope();
    if (scope !== undefined) await this.dropKey(scope);
  }

  dispose(): void {
    this.disposed = true;
    this.stop();
  }

  private permitted(): boolean {
    return !this.disposed && this.dependencies.consented() && this.dependencies.allowed();
  }

  private start(): RunningReports {
    const tracker = new DiagnosticReportTracker(
      {
        definitions: this.dependencies.definitions,
        now: this.dependencies.now,
        onFailure: (failure) => {
          this.record({ kind: 'failure', failure });
        },
      },
      this.dependencies.state.snapshot.runtime,
    );
    const stopState = this.dependencies.state.subscribe((snapshot) => {
      try {
        tracker.observe(snapshot.runtime);
      } catch {
        // The state publishes to the panel too: a report must never stop that.
      }
    });
    const stopEndings = localRunEndings.subscribe((ending) => {
      tracker.localEnding(ending);
    });
    const timer = setInterval(() => {
      void this.flush();
    }, DIAGNOSTIC_FLUSH_INTERVAL_MS);
    const controller = new AbortController();
    return {
      tracker,
      signal: controller.signal,
      stop: () => {
        controller.abort(new Error('Failure reports stopped.'));
        stopState();
        stopEndings();
        clearInterval(timer);
      },
    };
  }

  private stop(): void {
    this.running?.stop();
    this.running = undefined;
  }

  /** Fire and forget: a full or unwritable queue drops the report. */
  private record(fact: DiagnosticFact): void {
    const scope = this.dependencies.scope();
    if (scope === undefined || !this.permitted()) return;
    void this.enqueue(scope, fact).catch(() => undefined);
  }

  private async enqueue(scope: string, fact: DiagnosticFact): Promise<void> {
    const event = buildDiagnosticEvent(fact, {
      eventId: this.dependencies.eventId(),
      observedAt: new Date(this.dependencies.now()).toISOString(),
      sequence: this.sequence,
      extensionVersion: this.dependencies.extensionVersion,
      platform: this.dependencies.platform,
    });
    this.sequence += 1;
    if (event === undefined) return;
    await this.dependencies.queue.add(scope, event);
    // Consent may have been withdrawn, and the queue cleared, while the file was written.
    if (!this.permitted()) await this.dependencies.queue.remove(scope, [event]);
  }

  private async queueCounts(tracker: DiagnosticReportTracker, scope: string): Promise<void> {
    const counts = tracker.takeCounts();
    if (counts === undefined) return;
    for (const name of ['runsSucceeded', 'toolsSucceeded'] as const) {
      const value = counts[name];
      if (value > 0) await this.enqueue(scope, { kind: 'count', name, value });
    }
  }

  private waiting(scope: string): Promise<readonly DiagnosticEvent[]> {
    const { now, queue } = this.dependencies;
    return queue.peek(scope, DIAGNOSTIC_BATCH_EVENTS, now());
  }

  private async sendWaiting(scope: string, signal: AbortSignal): Promise<void> {
    const events = await this.waiting(scope);
    if (events.length === 0) return;
    const key = await this.registeredKey(scope, signal);
    const body = JSON.stringify(buildDiagnosticBatch(key.installationId, events));
    // Another account may have signed in while the key was registered.
    if (this.dependencies.scope() !== scope) return;
    signal.throwIfAborted();
    try {
      await this.dependencies.incidents.send(signerFor(key), key.keyId, body, signal);
    } catch (error: unknown) {
      await this.afterRefusal(scope, events, error);
      throw error;
    }
    await this.dependencies.queue.remove(scope, events);
  }

  private async registeredKey(
    scope: string,
    signal: AbortSignal,
  ): Promise<InstallationKey & { readonly keyId: string }> {
    const key = await this.dependencies.keys.loadOrCreate(scope);
    if (key.keyId !== undefined) return { ...key, keyId: key.keyId };
    const keyId = await this.dependencies.incidents.register(signerFor(key), signal);
    // Turned off meanwhile: the key was deleted here, so it must go there too.
    if (signal.aborted) await this.revoke(keyId);
    signal.throwIfAborted();
    const registered = { ...key, keyId };
    await this.dependencies.keys.save(scope, registered);
    return registered;
  }

  private async afterRefusal(
    scope: string,
    events: readonly DiagnosticEvent[],
    error: unknown,
  ): Promise<void> {
    if (!(error instanceof BackendRequestError)) return;
    if (DIAGNOSTIC_BAD_BATCH_STATUSES.includes(error.status)) {
      await this.dependencies.queue.remove(scope, events);
    }
    // A key the server no longer accepts is replaced the next time the window loads.
    if (error.status === 401) await this.dropKey(scope);
  }

  /** Best effort on the server, certain on this machine. */
  private async dropKey(scope: string): Promise<void> {
    const key = await this.dependencies.keys.load(scope);
    await this.dependencies.keys.forget(scope);
    if (key?.keyId !== undefined) await this.revoke(key.keyId);
  }

  private async revoke(keyId: string): Promise<void> {
    await this.dependencies.incidents
      .revoke(keyId, AbortSignal.timeout(DIAGNOSTIC_FLUSH_INTERVAL_MS))
      .catch(() => undefined);
  }

  /** One log line per window, whatever happens next. Never the server's text. */
  private sendFailed(error: unknown): void {
    const status = error instanceof BackendRequestError ? error.status : 0;
    this.failures += 1;
    this.refused = !mayPass(status);
    this.nextAttemptAt =
      this.dependencies.now() +
      Math.min(DIAGNOSTIC_FLUSH_INTERVAL_MS * 2 ** this.failures, DIAGNOSTIC_MAX_BACKOFF_MS);
    if (this.logged) return;
    this.logged = true;
    this.dependencies.logger.info(
      `Failure reports could not be sent (status ${String(status)}). Nothing else is affected.`,
    );
  }
}
