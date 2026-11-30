import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import {
  PRESENCE_FOLLOWER_GRACE_MS,
  PRESENCE_FOLLOWER_JITTER_MS,
  PRESENCE_INTERVAL_MS,
} from '../core/presence-heartbeat.constants';

import type { PresenceClaim, PresenceLeaseOptions } from './presence-lease-file.types';

interface LeaseRecord {
  readonly owner: string;
  readonly at: number;
}

/**
 * Lets one VS Code window send the heartbeat for all of them.
 *
 * Windows share only files (a `Memento` is not refreshed across windows), so
 * each account has one small file naming the window that beat last and when.
 * A window beats when the file is its own, missing or overdue. It holds a hash
 * of the account and a random window id, nothing else. Losing a race costs one
 * extra request, and storage that fails never stops the heartbeat.
 */
export class PresenceLeaseFile {
  private readonly owner: string;
  private readonly now: () => number;
  private readonly random: () => number;
  private held: string | undefined;

  constructor(
    private readonly directory: string,
    options: PresenceLeaseOptions = {},
  ) {
    this.owner = options.owner ?? randomUUID();
    this.now = options.now ?? Date.now;
    this.random = options.random ?? Math.random;
  }

  claim(account: string): PresenceClaim {
    const file = this.fileFor(account);
    const now = this.now();
    const record = readLease(file);
    if (record !== undefined && record.owner !== this.owner && isFresh(record, now)) {
      const jitter = Math.round(this.random() * PRESENCE_FOLLOWER_JITTER_MS);
      const due = record.at + PRESENCE_INTERVAL_MS + PRESENCE_FOLLOWER_GRACE_MS;
      return { claimed: false, retryInMs: due - now + jitter };
    }
    try {
      mkdirSync(this.directory, { recursive: true });
      writeFileSync(file, JSON.stringify({ owner: this.owner, at: now }), 'utf8');
      this.held = file;
    } catch {
      // Unusable storage only means the windows cannot share the work.
    }
    return { claimed: true };
  }

  /** Gives the lease up (sign-out, window closing), so another window takes over at once. */
  release(): void {
    const file = this.held;
    this.held = undefined;
    if (file === undefined || readLease(file)?.owner !== this.owner) return;
    try {
      unlinkSync(file);
    } catch {
      // A stale lease expires by itself.
    }
  }

  private fileFor(account: string): string {
    const digest = createHash('sha256').update(account, 'utf8').digest('hex').slice(0, 32);
    return path.join(this.directory, `presence-${digest}.json`);
  }
}

/** Overdue records, and ones dated further ahead than a clock can drift, are free. */
function isFresh(record: LeaseRecord, now: number): boolean {
  const age = now - record.at;
  return age < PRESENCE_INTERVAL_MS + PRESENCE_FOLLOWER_GRACE_MS && age > -PRESENCE_INTERVAL_MS;
}

function readLease(file: string): LeaseRecord | undefined {
  try {
    const value = JSON.parse(readFileSync(file, 'utf8')) as Partial<LeaseRecord> | null;
    return typeof value?.owner === 'string' && typeof value.at === 'number'
      ? { owner: value.owner, at: value.at }
      : undefined;
  } catch {
    return undefined;
  }
}
