import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { MAX_QUEUED_DIAGNOSTIC_EVENTS } from '../../src/core/diagnostic-report-event.constants';
import { DiagnosticReportQueueFile } from '../../src/infrastructure/diagnostic-report-queue-file';

import type { DiagnosticEvent } from '../../src/core/diagnostic-report-event.types';

const NOW = Date.parse('2026-12-23T10:00:00.000Z');
const SCOPE = 'a'.repeat(32);

function event(observedAt = new Date(NOW).toISOString()): DiagnosticEvent {
  return {
    event_id: randomUUID(),
    event_type: 'RUN',
    observed_at: observedAt,
    sequence: 0,
    extension_version: '1.2.3',
    os_family: 'LINUX',
    attempt_count: 1,
    outcome: 'FAILURE',
    retryable: false,
    consent_category: 'DIAGNOSTICS',
  };
}

let root: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'clawai-reports-'));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('DiagnosticReportQueueFile', () => {
  it('returns the oldest reports first and removes only what was sent', async () => {
    const queue = new DiagnosticReportQueueFile(root);
    const newer = event('2026-12-23T09:00:00.000Z');
    const older = event('2026-12-23T08:00:00.000Z');
    await queue.add(SCOPE, newer);
    await queue.add(SCOPE, older);

    expect(await queue.peek(SCOPE, 1, NOW)).toEqual([older]);
    await queue.remove(SCOPE, [older]);
    expect(await queue.peek(SCOPE, 10, NOW)).toEqual([newer]);
  });

  it('keeps accounts apart and clears all of them', async () => {
    const queue = new DiagnosticReportQueueFile(root);
    await queue.add(SCOPE, event());

    expect(await queue.peek('b'.repeat(32), 10, NOW)).toEqual([]);
    await queue.clear();
    await queue.clear();
    expect(await queue.peek(SCOPE, 10, NOW)).toEqual([]);
  });

  it('drops a new report when it is full', async () => {
    const dir = join(root, SCOPE);
    await mkdir(dir, { recursive: true });
    await Promise.all(
      Array.from({ length: MAX_QUEUED_DIAGNOSTIC_EVENTS }, (_, index) =>
        writeFile(join(dir, `${String(index)}.json`), '{}'),
      ),
    );

    expect(await new DiagnosticReportQueueFile(root).add(SCOPE, event())).toBe(false);
    expect(await readdir(dir)).toHaveLength(MAX_QUEUED_DIAGNOSTIC_EVENTS);
  });

  it('deletes damaged, tampered and stale files instead of sending them', async () => {
    const queue = new DiagnosticReportQueueFile(root);
    const dir = join(root, SCOPE);
    const tampered = event();
    await queue.add(SCOPE, event('2026-11-01T00:00:00.000Z'));
    await writeFile(join(dir, 'broken.json'), '{"half":');
    await writeFile(
      join(dir, `${tampered.event_id}.json`),
      JSON.stringify({ ...tampered, message: ['C:', 'Users', 'me', 'plan.md'].join('/') }),
    );

    expect(await queue.peek(SCOPE, 10, NOW)).toEqual([]);
    expect(await readdir(dir)).toEqual([]);
  });
});
