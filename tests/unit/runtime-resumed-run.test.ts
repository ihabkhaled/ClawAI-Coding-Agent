import { describe, expect, it, vi } from 'vitest';

import { RuntimeRunStateShadow } from '../../src/core/runtime/runtime-run-state-shadow';
import {
  backendEvent,
  journaledInvocation,
  newWindowState,
  resumeBudget,
  resumeEpochs,
  RUN_ID,
  toolCompleted,
  toolRequested,
  toolStarted,
  unusedBudget,
} from '../helpers/runtime-resume-harness';

import type { ExtensionState } from '../../src/core/extension-state';
import type { RuntimeEvent } from '../../src/core/runtime/runtime-protocol.schemas';
import type { RuntimeResumeSeed } from '../../src/core/runtime/runtime-resumed-run.types';

const CURSOR = 6;
const TURN = 'turn:model-open';
const OTHER_TURN = 'turn:model-other';

function seed(overrides: Partial<RuntimeResumeSeed> = {}): RuntimeResumeSeed {
  return {
    runId: RUN_ID,
    epochs: resumeEpochs,
    lastSequence: CURSOR,
    invocations: [
      journaledInvocation('asked', 'prepared'),
      journaledInvocation('running', 'executing'),
      journaledInvocation('finished', 'committed'),
      journaledInvocation('errored', 'failed'),
      journaledInvocation('stopped', 'cancelled'),
    ],
    ...overrides,
  };
}

function resumed(overrides: Partial<RuntimeResumeSeed> = {}): ExtensionState {
  const state = newWindowState();
  state.resumeRuntimeRun(seed(overrides));
  return state;
}

function created(): ExtensionState {
  const state = newWindowState();
  state.applyRuntimeEvent(backendEvent(0, 'run.created'));
  return state;
}

/** Applies the next event in line, whatever the run is at. */
function next(
  state: ExtensionState,
  type: string,
  payload: Record<string, unknown> = {},
  overrides: Partial<RuntimeEvent> = {},
): void {
  const sequence = (state.snapshot.runtime.runs[RUN_ID]?.lastSequence ?? -1) + 1;
  state.applyRuntimeEvent(backendEvent(sequence, type, payload, overrides));
}

function apply(state: ExtensionState, build: (sequence: number) => RuntimeEvent): void {
  state.applyRuntimeEvent(build((state.snapshot.runtime.runs[RUN_ID]?.lastSequence ?? -1) + 1));
}

const delta = (turnId: string, text = 'text') => ({ turnId, text });
const steering = (name: string, sequence: number) => ({
  steeringId: `steering:${name}`,
  sequence,
});
const refused = (type: string): string => `Runtime event ${type} has an invalid payload`;

describe('opening a resumed run', () => {
  it('starts a running run at the cursor and tells the listeners once', () => {
    const state = newWindowState();
    const listener = vi.fn();
    state.subscribe(listener);

    state.resumeRuntimeRun(seed());

    expect(state.snapshot.runtime.activeRunId).toBe(RUN_ID);
    expect(state.snapshot.runtime.runOrder).toEqual([RUN_ID]);
    expect(state.snapshot.runtime.runs[RUN_ID]).toMatchObject({
      epochs: resumeEpochs,
      lastSequence: CURSOR,
      status: 'running',
      timeline: [],
    });
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('does nothing when the journal recorded nothing', () => {
    const state = newWindowState();
    const before = state.snapshot;

    state.resumeRuntimeRun(seed({ lastSequence: -1 }));

    expect(state.snapshot).toBe(before);
    expect(() => {
      state.applyRuntimeEvent(backendEvent(1, 'run.claimed'));
    }).toThrow('must begin with run.created');
  });

  it('never replaces a run it holds, resumed or not', () => {
    for (const state of [created(), resumed()]) {
      const before = state.snapshot;

      state.resumeRuntimeRun(seed({ lastSequence: 40 }));

      expect(state.snapshot).toBe(before);
    }
  });

  it('makes room as the reducer does, by dropping a finished run and its event ids', () => {
    const state = newWindowState();
    for (let index = 0; index < 32; index += 1) {
      const runId = `runtime:old-${String(index).padStart(4, '0')}`;
      for (const [sequence, type] of ['run.created', 'run.completed'].entries()) {
        state.applyRuntimeEvent(
          backendEvent(sequence, type, {}, { runId, eventId: `${runId}:${String(sequence)}` }),
        );
      }
    }

    state.resumeRuntimeRun(seed());

    const { runOrder, runs, eventIds } = state.snapshot.runtime;
    expect(runOrder).toHaveLength(32);
    expect(runs['runtime:old-0000']).toBeUndefined();
    expect(eventIds['runtime:old-0000:0']).toBeUndefined();
    expect(runs[RUN_ID]?.status).toBe('running');
  });
});

describe('a resumed run keeps every admission check', () => {
  it.each([CURSOR, CURSOR + 2])('refuses sequence %i when the cursor is 6', (sequence) => {
    expect(() => {
      resumed().applyRuntimeEvent(backendEvent(sequence, 'run.claimed'));
    }).toThrow('Runtime event sequence must advance from 6 to 7');
  });

  it.each(['account', 'workspace', 'target', 'policy'] as const)(
    'refuses a changed %s epoch',
    (name) => {
      expect(() => {
        next(resumed(), 'run.claimed', {}, { epochs: { ...resumeEpochs, [name]: 99 } });
      }).toThrow(/epochs changed/u);
    },
  );

  it('refuses anything after a terminal event, a late result for an old call included', () => {
    const state = resumed();
    next(state, 'run.completed');

    expect(() => {
      next(state, 'run.claimed');
    }).toThrow(/already terminal/u);
    expect(() => {
      apply(state, (sequence) => toolCompleted(sequence, 'running'));
    }).toThrow(/already terminal/u);
  });

  it('ignores an exact replay without publishing, and refuses a changed one', () => {
    const state = resumed();
    const first = backendEvent(CURSOR + 1, 'model.delta', delta(TURN));
    state.applyRuntimeEvent(first);
    const before = state.snapshot;

    state.applyRuntimeEvent(first);

    expect(state.snapshot).toBe(before);
    expect(() => {
      state.applyRuntimeEvent({ ...first, payload: delta(TURN, 'other') });
    }).toThrow('conflicts with an earlier event');
  });

  it('still refuses a malformed payload for a relation it would otherwise lend', () => {
    expect(() => {
      next(resumed(), 'model.delta', { ...delta(TURN), extra: true });
    }).toThrow(refused('model.delta'));
    expect(() => {
      next(resumed(), 'tool.completed', { invocationId: 'invocation:running' });
    }).toThrow(refused('tool.completed'));
    expect(() => {
      next(resumed(), 'run.steering.applied', { steeringId: 'steering:early' });
    }).toThrow(refused('run.steering.applied'));
  });

  it('counts later budget usage from the first budget it holds', () => {
    const used = { ...unusedBudget, modelTurns: 3 };
    const state = resumed({ budget: { limits: resumeBudget, usage: used } });

    expect(() => {
      next(state, 'run.budget.updated', { limits: resumeBudget, usage: unusedBudget });
    }).toThrow(refused('run.budget.updated'));
  });
});

describe('a turn from before the restart', () => {
  it('is taken once, and then follows the ordinary rules', () => {
    const state = resumed();
    next(state, 'model.delta', delta(TURN));
    next(state, 'model.summary', { turnId: TURN, summary: 'done' });

    expect(() => {
      next(state, 'model.delta', delta(TURN));
    }).toThrow(refused('model.delta'));
    expect(() => {
      next(state, 'model.delta', delta(OTHER_TURN));
    }).toThrow(refused('model.delta'));
    expect(() => {
      next(state, 'model.turn.started', { turnId: TURN });
    }).toThrow(refused('model.turn.started'));
  });

  it('is not taken once a turn has opened since the restart', () => {
    const state = resumed();
    next(state, 'model.turn.started', { turnId: TURN });

    expect(() => {
      next(state, 'model.summary', { turnId: OTHER_TURN, summary: 'late' });
    }).toThrow(refused('model.summary'));
  });

  it('still needs the envelope to name the same turn, and obeys the byte cap', () => {
    expect(() => {
      next(resumed(), 'model.delta', delta(TURN), { turnId: OTHER_TURN });
    }).toThrow(/mismatched turn identifier/u);
    const state = resumed();
    next(state, 'model.delta', delta(TURN, 'a'.repeat(65_536)));
    expect(() => {
      next(state, 'model.delta', delta(TURN, 'a'));
    }).toThrow(refused('model.delta'));
  });
});

describe('a call from before the restart', () => {
  it.each(['asked', 'errored', 'stopped'])(
    'whose progress is unproven (%s) may start once and finish once',
    (name) => {
      const state = resumed();
      apply(state, (sequence) => toolStarted(sequence, name));
      expect(() => {
        apply(state, (sequence) => toolStarted(sequence, name));
      }).toThrow(refused('tool.started'));
      apply(state, (sequence) => toolCompleted(sequence, name));
      expect(() => {
        apply(state, (sequence) => toolCompleted(sequence, name));
      }).toThrow(refused('tool.completed'));
      expect(state.snapshot.runtime.runs[RUN_ID]?.invocations).toEqual({});
    },
  );

  it('that had started may only finish, once', () => {
    const state = resumed();
    expect(() => {
      apply(state, (sequence) => toolStarted(sequence, 'running'));
    }).toThrow(refused('tool.started'));
    apply(state, (sequence) => toolCompleted(sequence, 'running'));
    expect(() => {
      apply(state, (sequence) => toolCompleted(sequence, 'running'));
    }).toThrow(refused('tool.completed'));
  });

  it.each([toolStarted, toolCompleted])('that had finished takes nothing more', (build) => {
    expect(() => {
      apply(resumed(), (sequence) => build(sequence, 'finished'));
    }).toThrow(/has an invalid payload/u);
  });

  it.each(['asked', 'running', 'finished'])('(%s) cannot be requested again', (name) => {
    expect(() => {
      apply(resumed(), (sequence) => toolRequested(sequence, name));
    }).toThrow(refused('tool.requested'));
  });

  it.each([toolStarted, toolCompleted])('that the journal never listed is refused', (build) => {
    expect(() => {
      apply(resumed(), (sequence) => build(sequence, 'invented'));
    }).toThrow(/has an invalid payload/u);
  });

  it('still needs a matching correlation', () => {
    expect(() => {
      next(
        resumed(),
        'tool.started',
        { invocationId: 'invocation:asked' },
        { correlation: { invocationId: 'invocation:other' } },
      );
    }).toThrow(/mismatched invocation correlation/u);
  });

  it('leaves calls made since the restart to the ordinary rules', () => {
    const state = resumed();
    apply(state, (sequence) => toolRequested(sequence, 'fresh'));
    expect(() => {
      apply(state, (sequence) => toolCompleted(sequence, 'fresh'));
    }).toThrow(refused('tool.completed'));
    apply(state, (sequence) => toolStarted(sequence, 'fresh'));
    apply(state, (sequence) => toolCompleted(sequence, 'fresh'));
    expect(state.snapshot.runtime.runs[RUN_ID]?.invocations['invocation:fresh']).toMatchObject({
      status: 'succeeded',
    });
  });
});

describe('steering counted across the restart', () => {
  it('learns the count once, then counts strictly', () => {
    const state = resumed();
    next(state, 'run.steering.received', steering('third', 2));

    expect(() => {
      next(state, 'run.steering.received', steering('skipped', 5));
    }).toThrow(refused('run.steering.received'));
    next(state, 'run.steering.received', steering('fourth', 3));

    expect(state.snapshot.runtime.runs[RUN_ID]?.steeringNextSequence).toBe(4);
  });

  it('cannot count more earlier messages than there were earlier events', () => {
    expect(() => {
      next(resumed(), 'run.steering.received', steering('too-far', CURSOR + 1));
    }).toThrow(refused('run.steering.received'));
  });

  it.each([
    ['run.steering.applied', {}],
    ['run.steering.rejected', { reason: 'run-terminal' }],
  ])('takes %s for an earlier message once per message and number', (type, extra) => {
    const state = resumed();
    next(state, type, { ...steering('early', 1), ...extra });

    for (const name of ['early', 'same-number']) {
      expect(() => {
        next(state, type, { ...steering(name, 1), ...extra });
      }).toThrow(refused(type));
    }
    expect(() => {
      next(state, 'run.steering.received', steering('reused', 1));
    }).toThrow(refused('run.steering.received'));
    next(state, 'run.steering.received', steering('later', 2));
  });

  it('does not take an unseen message numbered after the learned count', () => {
    const state = resumed();
    next(state, 'run.steering.received', steering('third', 2));

    expect(() => {
      next(state, 'run.steering.applied', steering('never-received', 3));
    }).toThrow(refused('run.steering.applied'));
    next(state, 'run.steering.applied', steering('second', 1));
    next(state, 'run.steering.applied', steering('third', 2));
  });
});

describe('a run that was not resumed', () => {
  it.each<[string, Record<string, unknown>]>([
    ['model.delta', delta(TURN)],
    ['model.summary', { turnId: TURN, summary: 'done' }],
    ['tool.started', { invocationId: 'invocation:asked' }],
    ['run.steering.received', steering('third', 2)],
    ['run.steering.applied', steering('early', 0)],
  ])('still refuses %s for something it never saw', (type, payload) => {
    expect(() => {
      next(created(), type, payload);
    }).toThrow(refused(type));
  });

  it('includes one resumed at run.created, which has no earlier history', () => {
    const state = resumed({ lastSequence: 0 });

    expect(state.snapshot.runtime.runs[RUN_ID]).not.toHaveProperty('resumed');
    expect(() => {
      next(state, 'model.delta', delta(TURN));
    }).toThrow(refused('model.delta'));
  });
});

describe('the run-state shadow on a resumed run', () => {
  it('records nothing for an ordinary continuation', () => {
    const record = vi.fn();
    const state = newWindowState();
    state.shadowRunState(new RuntimeRunStateShadow(record));
    state.resumeRuntimeRun(seed());

    apply(state, (sequence) => toolCompleted(sequence, 'running'));
    apply(state, (sequence) => toolStarted(sequence, 'asked'));
    next(state, 'model.turn.started', { turnId: TURN });
    apply(state, (sequence) => toolRequested(sequence, 'fresh'));
    apply(state, (sequence) => toolCompleted(sequence, 'asked'));
    apply(state, (sequence) => toolStarted(sequence, 'fresh'));
    apply(state, (sequence) => toolCompleted(sequence, 'fresh'));
    next(state, 'run.completed');

    expect(record).not.toHaveBeenCalled();
  });

  it('still records an illegal transition made after the restart', () => {
    const record = vi.fn();
    const state = newWindowState();
    state.shadowRunState(new RuntimeRunStateShadow(record));
    state.resumeRuntimeRun(seed());

    apply(state, (sequence) => toolRequested(sequence, 'fresh'));
    next(state, 'run.completed');

    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({ from: 'WAITING_TOOL', transition: 'run.completed' }),
    );
  });
});
