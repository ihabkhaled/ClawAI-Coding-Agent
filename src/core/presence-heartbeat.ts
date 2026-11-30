import {
  PRESENCE_INTERVAL_MS,
  PRESENCE_MAX_BACKOFF_MS,
  PRESENCE_MIN_DELAY_MS,
  PRESENCE_SESSION_ENDED_STATUS,
  PRESENCE_UNSUPPORTED_STATUSES,
} from './presence-heartbeat.constants';

import type { PresenceAttempt, PresenceBeat } from './presence-heartbeat.types';

/** Reads a failed heartbeat request, from either HTTP client, into what to do next. */
export function presenceBeatForError(error: unknown): PresenceBeat {
  const { status, retryAfterMs } = (error ?? {}) as { status?: unknown; retryAfterMs?: unknown };
  if (status === PRESENCE_SESSION_ENDED_STATUS) return { kind: 'ended' };
  if (typeof status === 'number' && PRESENCE_UNSUPPORTED_STATUSES.includes(status)) {
    return { kind: 'unsupported' };
  }
  return { kind: 'failed', ...(typeof retryAfterMs === 'number' ? { retryAfterMs } : {}) };
}

/**
 * Presence every minute while somebody is here: once at start, then on a
 * timer, with the wait doubling while it fails. One beat at a time; `stop`
 * aborts the one in flight and leaves no timer. The timer never keeps a process
 * alive on its own.
 */
export class PresenceHeartbeat {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private inFlight: AbortController | undefined;
  private running = false;
  /** Bumped by `stop`, so a beat that finishes late schedules nothing. */
  private generation = 0;
  private failures = 0;

  constructor(private readonly attempt: PresenceAttempt) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.failures = 0;
    void this.tick(this.generation);
  }

  stop(): void {
    this.running = false;
    this.generation += 1;
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
    this.inFlight?.abort();
    this.inFlight = undefined;
  }

  private async tick(generation: number): Promise<void> {
    const controller = new AbortController();
    this.inFlight = controller;
    const beat = await this.attempt(controller.signal).catch((error: unknown): PresenceBeat =>
      presenceBeatForError(error),
    );
    if (generation !== this.generation) return;
    if (beat.kind === 'ended') {
      this.stop();
      return;
    }
    this.timer = setTimeout(() => {
      void this.tick(generation);
    }, this.delayAfter(beat));
    this.timer.unref();
  }

  private delayAfter(beat: Exclude<PresenceBeat, { kind: 'ended' }>): number {
    if (beat.kind === 'failed') {
      this.failures += 1;
      const grown = Math.min(PRESENCE_INTERVAL_MS * 2 ** this.failures, PRESENCE_MAX_BACKOFF_MS);
      return Math.max(grown, beat.retryAfterMs ?? 0);
    }
    this.failures = 0;
    if (beat.kind === 'unsupported') return PRESENCE_MAX_BACKOFF_MS;
    if (beat.kind === 'sent') return PRESENCE_INTERVAL_MS;
    return Math.min(Math.max(beat.retryInMs, PRESENCE_MIN_DELAY_MS), PRESENCE_INTERVAL_MS * 2);
  }
}
