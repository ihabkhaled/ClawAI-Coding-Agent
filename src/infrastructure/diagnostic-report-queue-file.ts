import { rm } from 'node:fs/promises';
import { join } from 'node:path';

import { MAILBOX_FILE_SUFFIX } from '../core/cross-window-mailbox.constants';
import {
  DIAGNOSTIC_EVENT_MAX_AGE_MS,
  MAX_QUEUED_DIAGNOSTIC_EVENTS,
} from '../core/diagnostic-report-event.constants';
import { diagnosticEventSchema } from '../core/diagnostic-report-event.schema';

import { listFinal, readJson, remove, writeAtomic } from './cross-window-mailbox-files';

import type { DiagnosticEvent } from '../core/diagnostic-report-event.types';

/**
 * Reports waiting to be sent: one small file each, in the extension's own
 * storage, so several windows can add and remove without a lock.
 */
export class DiagnosticReportQueueFile {
  constructor(private readonly root: string) {}

  /** False when the queue is full: the new report is dropped, nothing waits. */
  async add(scope: string, event: DiagnosticEvent): Promise<boolean> {
    const dir = join(this.root, scope);
    if ((await listFinal(dir)).length >= MAX_QUEUED_DIAGNOSTIC_EVENTS) return false;
    return writeAtomic(dir, event.event_id, JSON.stringify(event));
  }

  /** The oldest reports first. A damaged or too old file is deleted on the way. */
  async peek(scope: string, limit: number, now: number): Promise<readonly DiagnosticEvent[]> {
    const dir = join(this.root, scope);
    const events: DiagnosticEvent[] = [];
    for (const name of await listFinal(dir)) {
      const parsed = diagnosticEventSchema.safeParse(await readJson(join(dir, name)));
      const fresh =
        parsed.success &&
        `${parsed.data.event_id}${MAILBOX_FILE_SUFFIX}` === name &&
        now - Date.parse(parsed.data.observed_at) <= DIAGNOSTIC_EVENT_MAX_AGE_MS;
      if (fresh) events.push(parsed.data);
      else await remove(join(dir, name));
    }
    return events
      .sort((left, right) => left.observed_at.localeCompare(right.observed_at))
      .slice(0, limit);
  }

  async remove(scope: string, events: readonly DiagnosticEvent[]): Promise<void> {
    for (const event of events) {
      await remove(join(this.root, scope, `${event.event_id}${MAILBOX_FILE_SUFFIX}`));
    }
  }

  /** Every waiting report of every account on this machine. */
  async clear(): Promise<void> {
    await rm(this.root, { recursive: true, force: true });
  }
}
