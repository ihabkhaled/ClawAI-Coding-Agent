import { describe, expect, it, vi } from 'vitest';

import { localRunEndings } from '../../src/core/diagnostic-report-local-endings';
import {
  DiagnosticReportTracker,
  safeDiagnosticCode,
  toolArgumentsRefused,
} from '../../src/core/diagnostic-report-tracker';
import {
  createRuntimeSnapshot,
  reduceRuntimeEvent,
  type RuntimeSnapshot,
} from '../../src/core/runtime/runtime-event-reducer';
import {
  parseRuntimeEvent,
  type RuntimeEvent,
} from '../../src/core/runtime/runtime-protocol.schemas';
import { RuntimeStreamIdleError } from '../../src/core/runtime/runtime-stream-idle';
import { parseToolDefinition } from '../../src/core/runtime/runtime-tool-contracts';

const RUN = 'run-id-0001';
const SECRET_PATH = 'C:/Users/someone/private/plan.md';

const definition = parseToolDefinition({
  schemaVersion: '2.0',
  name: 'workspace.files',
  version: '2.0.0',
  description: 'Reads files.',
  operations: ['read'],
  riskClasses: ['inspect'],
  targetIds: ['target:workspace'],
  inputSchema: {
    type: 'object',
    properties: { path: { type: 'string' } },
    required: ['path'],
    additionalProperties: false,
  },
});

function event(
  sequence: number,
  type: string,
  payload: Record<string, unknown> = {},
  runId = RUN,
): RuntimeEvent {
  return parseRuntimeEvent({
    schemaVersion: '2.0',
    eventId: `event-${runId}-${String(sequence)}`,
    runId,
    sequence,
    timestamp: '2026-12-23T10:00:00.000Z',
    type,
    visibility: 'user',
    sensitivity: 'workspace',
    epochs: { account: 1, workspace: 2, target: 3, policy: 4 },
    payload,
  });
}

function invocation(args: Record<string, unknown>): Record<string, unknown> {
  return {
    schemaVersion: '2.0',
    invocationId: 'invocation-id-0001',
    runId: RUN,
    turnId: 'turn-id-0001',
    toolName: 'workspace.files',
    toolVersion: '2.0.0',
    operation: 'read',
    arguments: args,
    targetId: 'target:workspace',
    epochs: { account: 1, workspace: 2, target: 3, policy: 4 },
    idempotencyKey: 'invocation-key-0001',
    requestedAt: '2026-12-23T10:00:00.000Z',
  };
}

function reduce(events: readonly RuntimeEvent[], from = createRuntimeSnapshot()): RuntimeSnapshot {
  return events.reduce((snapshot, next) => reduceRuntimeEvent(snapshot, next), from);
}

function toolCall(args: Record<string, unknown>, status: string): RuntimeEvent[] {
  const call = invocation(args);
  return [
    event(0, 'run.created'),
    event(1, 'tool.requested', {
      invocationId: 'invocation-id-0001',
      invocation: call,
      operation: 'read',
      toolName: 'workspace.files',
    }),
    event(2, 'tool.started', { invocationId: 'invocation-id-0001' }),
    event(3, 'tool.completed', {
      invocationId: 'invocation-id-0001',
      status,
      receipt: {
        durationMs: 5,
        outputBytes: 10,
        receiptId: 'receipt-id-0001',
        redactionApplied: false,
        truncated: false,
      },
    }),
  ];
}

function failedRun(code: string, runId = RUN): RuntimeEvent[] {
  return [
    event(0, 'run.created', {}, runId),
    event(1, 'run.failed', { reason: { code, message: `Could not read ${SECRET_PATH}` } }, runId),
  ];
}

function tracker(baseline = createRuntimeSnapshot()) {
  const onFailure = vi.fn();
  const clock = { now: 1_000 };
  return {
    onFailure,
    clock,
    subject: new DiagnosticReportTracker(
      { onFailure, definitions: () => [definition], now: () => clock.now },
      baseline,
    ),
  };
}

describe('DiagnosticReportTracker', () => {
  it('reports a failed run once, by code, without its message', () => {
    const { onFailure, subject } = tracker();
    const failed = reduce(failedRun('RUNTIME_INTERNAL'));

    subject.observe(failed);
    subject.observe(failed);
    subject.observe({ ...failed });
    subject.localEnding({ kind: 'thrown', runId: RUN, error: new Error(SECRET_PATH) });

    expect(onFailure).toHaveBeenCalledTimes(1);
    expect(onFailure).toHaveBeenCalledWith({
      kind: 'run-failed',
      code: 'RUNTIME_INTERNAL',
      attempt: 1,
      retryable: false,
      text: { message: 'class=Other step=start' },
    });
    expect(JSON.stringify(onFailure.mock.calls)).not.toContain('private');
  });

  it('never reports what happened before the user turned reports on', () => {
    const before = reduce(failedRun('RUNTIME_INTERNAL'));
    const { onFailure, subject } = tracker(before);

    subject.observe({ ...before });

    expect(onFailure).not.toHaveBeenCalled();
  });

  it('calls an idle or stuck run a stall', () => {
    const { onFailure, subject } = tracker();

    subject.observe(reduce(failedRun('RUNTIME_STREAM_IDLE')));
    subject.localEnding({
      kind: 'event',
      event: event(9, 'run.failed', { reason: { code: 'RUNTIME_RUN_STUCK' } }, 'run-id-0002'),
    });

    expect(onFailure.mock.calls.map(([failure]) => failure.kind)).toEqual([
      'run-stalled',
      'run-stalled',
    ]);
  });

  it('counts provider tries and calls the last one exhausted', () => {
    const { onFailure, subject } = tracker();
    let snapshot = createRuntimeSnapshot();
    for (const runId of ['run-id-0001', 'run-id-0002', 'run-id-0003']) {
      snapshot = reduce(failedRun('CLOUD_PROVIDER_UNAVAILABLE', runId), snapshot);
      subject.observe(snapshot);
    }

    expect(onFailure.mock.calls.map(([failure]) => [failure.kind, failure.attempt])).toEqual([
      ['run-failed', 1],
      ['run-failed', 2],
      ['retries-exhausted', 3],
    ]);
  });

  it('starts the tries again when the last provider failure was long ago', () => {
    const { clock, onFailure, subject } = tracker();
    const first = reduce(failedRun('CLOUD_PROVIDER_UNAVAILABLE'));
    subject.observe(first);
    clock.now += 60 * 60_000;
    subject.observe(reduce(failedRun('CLOUD_PROVIDER_UNAVAILABLE', 'run-id-0002'), first));

    expect(onFailure).toHaveBeenLastCalledWith(expect.objectContaining({ attempt: 1 }));
  });

  it('stays quiet about answers: a plan limit, a cancel, a refused permission', () => {
    const { onFailure, subject } = tracker();

    subject.localEnding({
      kind: 'thrown',
      runId: undefined,
      error: Object.assign(new Error('limit'), { refusalCode: 'RUNTIME_QUOTA_EXCEEDED' }),
    });
    subject.observe(reduce([event(0, 'run.created'), event(1, 'run.cancelled')]));
    subject.localEnding({ kind: 'event', event: event(1, 'run.blocked', {}, 'run-id-0002') });
    subject.localEnding({ kind: 'thrown', runId: 'run-id-0002', error: new Error('ended') });

    expect(onFailure).not.toHaveBeenCalled();
  });

  it('reads a thrown error as a status or a transport code, never as text', () => {
    const { onFailure, subject } = tracker();

    subject.localEnding({
      kind: 'thrown',
      runId: 'run-id-0001',
      error: Object.assign(new Error(SECRET_PATH), { status: 503, retryable: true }),
    });
    subject.localEnding({
      kind: 'thrown',
      runId: 'run-id-0002',
      error: Object.assign(new Error(SECRET_PATH), { code: 'ECONNRESET', retryable: true }),
    });
    subject.localEnding({ kind: 'thrown', runId: 'run-id-0003', error: SECRET_PATH });
    subject.localEnding({
      kind: 'thrown',
      runId: 'run-id-0004',
      error: new RuntimeStreamIdleError(1),
    });

    expect(onFailure.mock.calls.map(([failure]) => [failure.kind, failure.code])).toEqual([
      ['retries-exhausted', 'HTTP_503'],
      ['retries-exhausted', 'ECONNRESET'],
      ['run-failed', 'UNKNOWN'],
    ]);
  });

  it('reports a tool call whose arguments do not fit, naming only the tool', () => {
    const { onFailure, subject } = tracker();

    subject.observe(reduce(toolCall({ file: SECRET_PATH }, 'failed')));

    expect(onFailure).toHaveBeenCalledWith({
      kind: 'tool-arguments-invalid',
      code: 'TOOL_ARGUMENTS_INVALID',
      toolName: 'workspace.files',
      attempt: 1,
      retryable: true,
      text: { message: 'class=Other step=tool-admission' },
    });
    expect(JSON.stringify(onFailure.mock.calls)).not.toContain('private');
  });

  it('does not report an ordinary tool failure', () => {
    const { onFailure, subject } = tracker();

    subject.observe(reduce(toolCall({ path: SECRET_PATH }, 'failed')));

    expect(onFailure).not.toHaveBeenCalled();
    expect(subject.takeCounts()).toBeUndefined();
  });

  it('counts successes as numbers and starts again after they are taken', () => {
    const { subject } = tracker();

    subject.observe(
      reduce([...toolCall({ path: 'a.md' }, 'succeeded'), event(4, 'run.completed')]),
    );

    expect(subject.takeCounts()).toEqual({ runsSucceeded: 1, toolsSucceeded: 1 });
    expect(subject.takeCounts()).toBeUndefined();
  });
});

describe('diagnostic report helpers', () => {
  it('lets only a code-shaped value through', () => {
    expect(safeDiagnosticCode('RUNTIME_STREAM_IDLE')).toBe('RUNTIME_STREAM_IDLE');
    for (const value of [SECRET_PATH, 'lower_case', 'A', `A${'B'.repeat(80)}`, 42, undefined]) {
      expect(safeDiagnosticCode(value)).toBe('UNKNOWN');
    }
  });

  it('does not blame the arguments when the call or the tool cannot be read', () => {
    expect(toolArgumentsRefused([definition], undefined)).toBe(false);
    expect(toolArgumentsRefused([], invocation({}))).toBe(false);
    expect(toolArgumentsRefused([definition], invocation({ path: 'a.md' }))).toBe(false);
    expect(toolArgumentsRefused([definition], invocation({}))).toBe(true);
  });

  it('keeps a throwing listener away from the run', () => {
    const heard = vi.fn();
    const stops = [
      localRunEndings.subscribe(() => {
        throw new Error('broken listener');
      }),
      localRunEndings.subscribe(heard),
    ];

    expect(() => {
      localRunEndings.publish({ kind: 'thrown', runId: RUN, error: new Error('x') });
    }).not.toThrow();
    expect(heard).toHaveBeenCalledTimes(1);

    for (const stop of stops) stop();
    localRunEndings.publish({ kind: 'thrown', runId: RUN, error: new Error('x') });
    expect(heard).toHaveBeenCalledTimes(1);
  });
});
