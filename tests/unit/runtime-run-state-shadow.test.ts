import { readFileSync } from 'node:fs';

import { describe, expect, it, vi } from 'vitest';

import { ExtensionState, type ExtensionSnapshot } from '../../src/core/extension-state';
import {
  createRuntimeSnapshot,
  type RuntimeRunSnapshot,
} from '../../src/core/runtime/runtime-event-reducer';
import { RuntimeRunStateShadow } from '../../src/core/runtime/runtime-run-state-shadow';
import {
  RUNTIME_SHADOW_LOG_MESSAGE,
  RUNTIME_SHADOW_MAX_RECORDS_PER_RUN,
} from '../../src/core/runtime/runtime-run-state-shadow.constants';
import { OutputLogger } from '../../src/infrastructure/output-logger';
import { logRunStateDisagreements } from '../../src/infrastructure/runtime-run-state-log';

import type { RuntimeEvent } from '../../src/core/runtime/runtime-protocol.schemas';
import type { RuntimeRunStateDisagreement } from '../../src/core/runtime/runtime-run-state-shadow.types';

const RUN_ID = 'runtime:shadow-test';
/** Stands for model or user text. It must never reach a record or a log line. */
const PAYLOAD_TEXT = 'PAYLOAD-TEXT-THAT-MUST-NOT-BE-LOGGED';

type Step = readonly [type: string, payload?: RuntimeEvent['payload']];

function events(steps: readonly Step[]): RuntimeEvent[] {
  return steps.map(([type, payload = {}], sequence) => ({
    schemaVersion: '2.0',
    eventId: `event:shadow:${String(sequence)}`,
    runId: RUN_ID,
    ...(typeof payload.turnId === 'string' ? { turnId: payload.turnId } : {}),
    sequence,
    timestamp: '2026-11-29T10:00:00.000Z',
    type,
    visibility: 'user',
    sensitivity: 'sensitive-redacted',
    epochs: { account: 1, workspace: 1, target: 1, policy: 1 },
    payload,
  }));
}

const created: Step = ['run.created'];
const claimed: Step = ['run.claimed', { status: 'claimed' }];
const turn = (turnId: string): Step => ['model.turn.started', { turnId }];
const requested = (name: string): Step => [
  'tool.requested',
  { invocationId: `invocation:${name}`, operation: 'read', toolName: 'workspace.files' },
];
const started = (name: string): Step => ['tool.started', { invocationId: `invocation:${name}` }];
const completed = (name: string): Step => [
  'tool.completed',
  {
    invocationId: `invocation:${name}`,
    status: 'succeeded',
    receipt: {
      durationMs: 1,
      outputBytes: 1,
      receiptId: `receipt:${name}`,
      redactionApplied: false,
      truncated: false,
    },
  },
];

const legalRun: readonly Step[] = [
  created,
  claimed,
  ['run.provider-dispatched', { status: 'dispatched' }],
  ['run.usage', { costMicros: 5 }],
  turn('turn:shadow-1'),
  ['model.delta', { turnId: 'turn:shadow-1', text: PAYLOAD_TEXT }],
  ['model.summary', { turnId: 'turn:shadow-1', summary: PAYLOAD_TEXT }],
  // Two calls side by side: one wait, two results.
  requested('first'),
  started('first'),
  requested('second'),
  started('second'),
  completed('first'),
  ['run.phase', { phase: 'executing' }],
  completed('second'),
  ['run.steering.received', { steeringId: 'steering:shadow', sequence: 0 }],
  claimed,
  turn('turn:shadow-2'),
  ['run.something-new', { note: PAYLOAD_TEXT }],
  ['run.completed'],
];

const completedWhileWaiting: readonly Step[] = [
  created,
  claimed,
  requested('first'),
  started('first'),
  ['run.completed'],
];

function newState(): ExtensionState {
  return new ExtensionState({ runtime: createRuntimeSnapshot() } as unknown as ExtensionSnapshot);
}

function shadowed(record = vi.fn<(entry: RuntimeRunStateDisagreement) => void>()) {
  const state = newState();
  state.shadowRunState(new RuntimeRunStateShadow(record));
  return { state, record };
}

/** Feeds both states the same stream and requires them to agree after every event. */
function expectSameBehaviour(stream: readonly RuntimeEvent[], subject: ExtensionState): void {
  const plain = newState();
  const plainListener = vi.fn();
  const subjectListener = vi.fn();
  plain.subscribe(plainListener);
  subject.subscribe(subjectListener);
  for (const event of stream) {
    plain.applyRuntimeEvent(event);
    subject.applyRuntimeEvent(event);
    expect(subject.snapshot.runtime).toEqual(plain.snapshot.runtime);
    expect(subjectListener).toHaveBeenCalledTimes(plainListener.mock.calls.length);
  }
}

describe('run-state shadow on admission', () => {
  it('records nothing for a legal run and changes nothing', () => {
    const { state, record } = shadowed();

    expectSameBehaviour(events(legalRun), state);

    expect(state.snapshot.runtime.runs[RUN_ID]?.status).toBe('completed');
    expect(record).not.toHaveBeenCalled();
  });

  it('records nothing for the recorded real run', () => {
    const recorded = JSON.parse(
      readFileSync(
        new URL('../fixtures/journals/runtime-completed-run.journal.json', import.meta.url),
        'utf8',
      ),
    ) as RuntimeEvent[];
    const { state, record } = shadowed();

    expectSameBehaviour(recorded, state);

    expect(record).not.toHaveBeenCalled();
  });

  it.each([
    ['cancelled before any work', [created, ['run.cancelled']]],
    [
      'out of budget while a tool runs',
      [
        created,
        claimed,
        requested('first'),
        started('first'),
        ['run.failed', { reason: { code: 'RUNTIME_BUDGET_EXHAUSTED', message: 'spent' } }],
      ],
    ],
    ['blocked after a tool', [created, turn('turn:shadow-1'), requested('a'), ['run.blocked']]],
    [
      'ended paused by a credit refusal',
      [
        created,
        claimed,
        requested('first'),
        started('first'),
        ['run.paused', { reason: { code: 'PAYG_CREDIT_EXHAUSTED', message: 'spent' } }],
      ],
    ],
  ] as const)('accepts a run %s', (_label, steps) => {
    const { state, record } = shadowed();

    expectSameBehaviour(events(steps as readonly Step[]), state);

    expect(record).not.toHaveBeenCalled();
  });

  it('admits an illegal transition unchanged and records ids, states and types only', () => {
    const { state, record } = shadowed();

    expectSameBehaviour(events(completedWhileWaiting), state);

    expect(state.snapshot.runtime.runs[RUN_ID]?.status).toBe('completed');
    expect(record.mock.calls).toEqual([
      [
        {
          runId: RUN_ID,
          eventId: 'event:shadow:4',
          sequence: 4,
          eventType: 'run.completed',
          from: 'WAITING_TOOL',
          transition: 'run.completed',
        },
      ],
    ]);
  });

  it('takes up the reducer view after a disagreement, so it is one record and not a cascade', () => {
    const { state, record } = shadowed();

    expectSameBehaviour(
      events([
        created,
        requested('first'),
        started('first'),
        completed('first'),
        ['run.completed'],
      ]),
      state,
    );

    expect(record).toHaveBeenCalledTimes(1);
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({ from: 'CREATED', transition: 'tool.requested' }),
    );
  });

  it('ignores a replayed event: nothing is published and nothing is recorded twice', () => {
    const { state, record } = shadowed();
    const listener = vi.fn();
    const [first, illegal] = events([created, ['run.completed']]);
    if (first === undefined || illegal === undefined) throw new Error('missing events');
    state.subscribe(listener);
    state.applyRuntimeEvent(first);
    state.applyRuntimeEvent(first);
    state.applyRuntimeEvent(illegal);
    const afterIllegal = state.snapshot;

    state.applyRuntimeEvent(illegal);

    expect(state.snapshot).toBe(afterIllegal);
    expect(listener).toHaveBeenCalledTimes(3);
    expect(record).toHaveBeenCalledTimes(1);
  });

  it('keeps the reducer refusals exactly as they were, and records none of them', () => {
    const { state, record } = shadowed();
    const [first, second, third] = events([created, claimed, ['run.completed']]);
    if (first === undefined || second === undefined || third === undefined) {
      throw new Error('missing events');
    }
    state.applyRuntimeEvent(first);
    const before = state.snapshot;

    expect(() => {
      state.applyRuntimeEvent(third);
    }).toThrow('Runtime event sequence must advance from 0 to 1');
    expect(() => {
      state.applyRuntimeEvent({ ...first, type: 'run.claimed' });
    }).toThrow('conflicts with an earlier event');
    expect(state.snapshot).toBe(before);
    expect(record).not.toHaveBeenCalled();
  });

  it('a throwing recorder cannot break the run', () => {
    const record = vi.fn<(entry: RuntimeRunStateDisagreement) => void>(() => {
      throw new Error('the log is gone');
    });
    const { state } = shadowed(record);

    expectSameBehaviour(
      events([
        created,
        requested('first'),
        started('first'),
        completed('first'),
        ['run.completed'],
      ]),
      state,
    );

    expect(state.snapshot.runtime.runs[RUN_ID]?.status).toBe('completed');
    expect(record).toHaveBeenCalledTimes(1);
  });

  it('goes quiet after the per-run bound', () => {
    const record = vi.fn<(entry: RuntimeRunStateDisagreement) => void>();
    const shadow = new RuntimeRunStateShadow(record);
    // A completion while a call is still out is illegal every time. The reducer
    // refuses a second completion, so the shadow is fed its projections directly.
    const waiting = (): RuntimeRunSnapshot =>
      ({
        status: 'running',
        invocations: { 'invocation:a': { status: 'running' } },
      }) as unknown as RuntimeRunSnapshot;
    const [illegal] = events([['run.completed']]);
    if (illegal === undefined) throw new Error('missing event');
    let previous = waiting();
    shadow.observe(undefined, previous, illegal);

    for (let index = 0; index < 4 * RUNTIME_SHADOW_MAX_RECORDS_PER_RUN; index += 1) {
      const next = waiting();
      shadow.observe(previous, next, illegal);
      previous = next;
    }

    expect(record).toHaveBeenCalledTimes(RUNTIME_SHADOW_MAX_RECORDS_PER_RUN);
  });

  it('attached in the middle of a run, starts from the reducer view without a false record', () => {
    const state = newState();
    const record = vi.fn();
    const stream = events([
      created,
      claimed,
      requested('first'),
      started('first'),
      completed('first'),
      ['run.completed'],
    ]);
    for (const event of stream.slice(0, 4)) state.applyRuntimeEvent(event);

    state.shadowRunState(new RuntimeRunStateShadow(record));
    for (const event of stream.slice(4)) state.applyRuntimeEvent(event);

    expect(record).not.toHaveBeenCalled();
  });

  it('writes through the redacting logger without any payload text', () => {
    const lines: string[] = [];
    const logger = new OutputLogger({
      appendLine: (line: string) => lines.push(line),
    } as never);
    const state = newState();
    logRunStateDisagreements(state, logger);

    for (const event of events([
      created,
      ['run.completed', { reason: { code: 'SOME_CODE', message: PAYLOAD_TEXT } }],
    ])) {
      state.applyRuntimeEvent(event);
    }

    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain(`WARN ${RUNTIME_SHADOW_LOG_MESSAGE}`);
    expect(lines[0]).toContain('"from":"CREATED"');
    expect(lines[0]).toContain(`"runId":"${RUN_ID}"`);
    expect(lines[0]).not.toContain(PAYLOAD_TEXT);
    expect(lines[0]).not.toContain('SOME_CODE');
  });

  it('a logger that throws cannot break the run', () => {
    const state = newState();
    logRunStateDisagreements(state, {
      warn: () => {
        throw new Error('channel disposed');
      },
    });

    expectSameBehaviour(events(completedWhileWaiting), state);
  });
});
