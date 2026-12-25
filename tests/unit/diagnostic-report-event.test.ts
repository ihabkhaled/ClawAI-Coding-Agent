import { describe, expect, it } from 'vitest';

import {
  buildDiagnosticBatch,
  buildDiagnosticEvent,
  exampleDiagnosticBatch,
} from '../../src/core/diagnostic-report-event';
import {
  diagnosticBatchSchema,
  diagnosticEventSchema,
} from '../../src/core/diagnostic-report-event.schema';

import type { DiagnosticEnvelope } from '../../src/core/diagnostic-report-event.types';
import type { DiagnosticFailure } from '../../src/core/diagnostic-report-signals.types';

const envelope: DiagnosticEnvelope = {
  eventId: '11111111-1111-4111-8111-111111111111',
  observedAt: '2026-12-23T10:00:00.000Z',
  sequence: 4,
  extensionVersion: '1.200.0',
  platform: 'win32',
};

function build(failure: Partial<DiagnosticFailure>, extra: Partial<DiagnosticEnvelope> = {}) {
  return buildDiagnosticEvent(
    {
      kind: 'failure',
      failure: {
        kind: 'run-failed',
        code: 'HTTP_503',
        attempt: 1,
        retryable: false,
        text: { message: 'class=Other step=stream' },
        ...failure,
      },
    },
    { ...envelope, ...extra },
  );
}

describe('buildDiagnosticEvent', () => {
  it('sends exactly the agreed fields and nothing else', () => {
    expect(build({})).toEqual({
      event_id: envelope.eventId,
      event_type: 'RUN',
      observed_at: envelope.observedAt,
      sequence: 4,
      extension_version: '1.200.0',
      os_family: 'WINDOWS',
      error_code: 'HTTP_503',
      message: 'class=Other step=stream',
      attempt_count: 1,
      outcome: 'FAILURE',
      retryable: false,
      consent_category: 'DIAGNOSTICS',
    });
  });

  it('maps each kind of failure', () => {
    expect(build({ kind: 'run-stalled' })).toMatchObject({ event_type: 'RUN', outcome: 'TIMEOUT' });
    expect(build({ kind: 'retries-exhausted', attempt: 3 })).toMatchObject({
      event_type: 'RECOVERY',
      recovery_result: 'FAILED',
      attempt_count: 3,
    });
    expect(build({ kind: 'tool-arguments-invalid', toolName: 'workspace.files' })).toMatchObject({
      event_type: 'TOOL_CALL',
      tool_name: 'workspace.files',
    });
  });

  it('names only the operating system family', () => {
    expect(build({}, { platform: 'darwin' })?.os_family).toBe('MACOS');
    expect(build({}, { platform: 'linux' })?.os_family).toBe('LINUX');
    expect(build({}, { platform: 'freebsd' })?.os_family).toBe('OTHER');
  });

  it('drops the whole report when a value could be free text', () => {
    expect(build({ code: 'could not open C:/Users/me/plan.md' })).toBeUndefined();
    expect(
      build({ kind: 'tool-arguments-invalid', toolName: '../../private/file name' }),
    ).toBeUndefined();
    expect(build({}, { extensionVersion: 'not a version' })).toBeUndefined();
  });

  it('sends a success as a capped number', () => {
    const event = buildDiagnosticEvent(
      { kind: 'count', name: 'toolsSucceeded', value: 5_000 },
      envelope,
    );
    expect(event).toMatchObject({
      event_type: 'TOOL_CALL',
      outcome: 'SUCCESS',
      attempt_count: 1_000,
    });
    expect(event).not.toHaveProperty('error_code');
  });

  it('cannot carry free text or an id even when one is added', () => {
    const event = build({});
    for (const field of ['message', 'log_tail', 'run_id', 'session_id', 'model_id', 'path']) {
      expect(diagnosticEventSchema.safeParse({ ...event, [field]: 'x' }).success).toBe(false);
    }
  });
});

describe('batches', () => {
  it('shows an example that is itself a valid batch', () => {
    const example = exampleDiagnosticBatch({
      extensionVersion: '1.200.0',
      platform: 'linux',
      observedAt: envelope.observedAt,
    });
    expect(diagnosticBatchSchema.safeParse(example).success).toBe(true);
    expect(example.events).toHaveLength(2);
  });

  it('refuses an empty or oversized batch', () => {
    const event = build({});
    if (event === undefined) throw new Error('the event must build');
    const id = envelope.eventId;
    expect(diagnosticBatchSchema.safeParse(buildDiagnosticBatch(id, [])).success).toBe(false);
    const many = Array.from({ length: 21 }, () => event);
    expect(diagnosticBatchSchema.safeParse(buildDiagnosticBatch(id, many)).success).toBe(false);
  });
});
