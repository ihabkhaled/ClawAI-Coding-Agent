import { describe, expect, it, vi } from 'vitest';

import { webText } from '../../src/core/web-text';
import {
  backendEvent,
  journaledInvocation,
  newWindowState,
  resumableJournal,
  resumeEpochs,
  resumeHost,
  RUN_ID,
  THREAD_ID,
  toolCompleted,
  toolRequested,
  toolStarted,
} from '../helpers/runtime-resume-harness';

vi.mock('vscode', () => ({ l10n: { t: (message: string) => message } }));

const NEW_TURN = 'turn:model-after';
const OLD_TURN = 'turn:model-before';

describe('a run recovered after a restart', () => {
  it('still holds the web text of its conversation', async () => {
    webText.use(undefined);
    webText.mark(THREAD_ID);
    const host = resumeHost({ replay: [backendEvent(7, 'run.completed')] });

    await host.recover(resumableJournal(6));

    expect(webText.holds(RUN_ID)).toBe(true);
    webText.use(undefined);
  });

  it('dispatches a new tool call, follows a new turn and finishes', async () => {
    const host = resumeHost({
      replay: [toolRequested(7, 'after'), toolStarted(8, 'after')],
      afterResult: [
        toolCompleted(9, 'after'),
        backendEvent(10, 'model.turn.started', { turnId: NEW_TURN }),
        backendEvent(11, 'model.delta', { turnId: NEW_TURN, text: 'done' }),
        backendEvent(12, 'model.summary', { turnId: NEW_TURN, summary: 'done' }),
        backendEvent(13, 'run.completed'),
      ],
    });

    await host.recover(resumableJournal(6));

    expect(host.execute).toHaveBeenCalledTimes(1);
    expect(host.backend.submitRuntimeResult).toHaveBeenCalledTimes(1);
    expect(host.backend.openRuntimeStream.mock.calls[0]?.[1]).toBe(6);
    expect(host.state.snapshot.runtime.runs[RUN_ID]).toMatchObject({
      status: 'completed',
      lastSequence: 13,
      invocations: { 'invocation:after': { status: 'succeeded' } },
      turns: { [NEW_TURN]: { status: 'completed' } },
    });
    expect(host.saved.at(-1)).toMatchObject({ lifecycle: 'completed', lastEventSequence: 13 });
    expect(host.backend.cancelRuntime).not.toHaveBeenCalled();
  });

  it('takes the rest of the turn that was open at the cursor', async () => {
    const host = resumeHost({
      replay: [
        backendEvent(7, 'model.delta', { turnId: OLD_TURN, text: 'rest of the answer' }),
        backendEvent(8, 'model.summary', { turnId: OLD_TURN, summary: 'answered' }),
        backendEvent(9, 'run.completed'),
      ],
    });

    await host.recover(resumableJournal(6));

    expect(host.state.snapshot.runtime.runs[RUN_ID]).toMatchObject({
      status: 'completed',
      turns: { [OLD_TURN]: { status: 'completed', summary: 'answered', textBytes: 18 } },
    });
    expect(host.panel.map((candidate) => candidate.type)).toEqual([
      'model.delta',
      'model.summary',
      'run.completed',
    ]);
    expect(host.backend.cancelRuntime).not.toHaveBeenCalled();
  });

  it.each(['prepared', 'executing'] as const)(
    'takes the end of a call journaled as %s and does not run it again',
    async (effectState) => {
      const host = resumeHost({
        replay: [
          ...(effectState === 'prepared' ? [toolStarted(7, 'before')] : []),
          toolCompleted(effectState === 'prepared' ? 8 : 7, 'before'),
          backendEvent(effectState === 'prepared' ? 9 : 8, 'run.completed'),
        ],
      });

      await host.recover(resumableJournal(6, [journaledInvocation('before', effectState)]));

      const run = host.state.snapshot.runtime.runs[RUN_ID];
      expect(run?.status).toBe('completed');
      // The journal holds no name for the call, so none is invented for the panel.
      expect(run?.invocations).toEqual({});
      expect(run?.invocationOrder).toEqual([]);
      expect(host.execute).not.toHaveBeenCalled();
      expect(host.saved.at(-1)?.invocations[0]?.effectState).toBe('committed');
    },
  );

  it.each(['prepared', 'executing', 'committed'] as const)(
    'refuses a second request for a call journaled as %s, before anything runs',
    async (effectState) => {
      const host = resumeHost({ replay: [toolRequested(7, 'before')] });

      await expect(
        host.recover(resumableJournal(6, [journaledInvocation('before', effectState)])),
      ).rejects.toThrow('Runtime event tool.requested has an invalid payload');

      expect(host.execute).not.toHaveBeenCalled();
      expect(host.backend.submitRuntimeResult).not.toHaveBeenCalled();
      expect(host.backend.cancelRuntime).toHaveBeenCalledTimes(1);
    },
  );

  it('refuses a result for a call the journal never saw', async () => {
    const host = resumeHost({ replay: [toolCompleted(7, 'unknown')] });

    await expect(host.recover(resumableJournal(6))).rejects.toThrow(
      'Runtime event tool.completed has an invalid payload',
    );
  });

  it('refuses an event whose epochs changed', async () => {
    const host = resumeHost({
      replay: [
        backendEvent(
          7,
          'run.phase',
          { phase: 'executing' },
          { epochs: { ...resumeEpochs, account: 99 } },
        ),
      ],
    });

    await expect(host.recover(resumableJournal(6))).rejects.toThrow(/epochs changed/u);

    expect(host.state.snapshot.runtime.runs[RUN_ID]?.lastSequence).toBe(6);
  });

  it('keeps the history of a window that already holds the run', async () => {
    const state = newWindowState();
    for (const candidate of [
      backendEvent(0, 'run.created'),
      backendEvent(1, 'model.turn.started', { turnId: OLD_TURN }),
    ]) {
      state.applyRuntimeEvent(candidate);
    }
    const host = resumeHost({
      state,
      replay: [
        backendEvent(2, 'model.summary', { turnId: OLD_TURN, summary: 'answered' }),
        backendEvent(3, 'run.completed'),
      ],
    });

    await host.recover(resumableJournal(1));

    const run = state.snapshot.runtime.runs[RUN_ID];
    expect(run?.timeline.map((candidate) => candidate.sequence)).toEqual([0, 1, 2, 3]);
    expect(run).not.toHaveProperty('resumed');
  });

  it('stays strict about history in a window that already holds the run', async () => {
    const state = newWindowState();
    state.applyRuntimeEvent(backendEvent(0, 'run.created'));
    const host = resumeHost({
      state,
      replay: [backendEvent(1, 'model.delta', { turnId: OLD_TURN, text: 'never opened' })],
    });

    await expect(host.recover(resumableJournal(0))).rejects.toThrow(
      'Runtime event model.delta has an invalid payload',
    );
  });

  it('still reaches the backend when it has to cancel', async () => {
    const host = resumeHost({ replay: [backendEvent(9, 'run.phase', { phase: 'executing' })] });

    await expect(host.recover(resumableJournal(6))).rejects.toThrow(/sequence must advance/u);

    expect(host.backend.cancelRuntime).toHaveBeenCalledTimes(1);
    expect(host.panel.map((candidate) => candidate.type)).toEqual(['run.cancelled']);
    expect(host.state.snapshot.runtime.runs[RUN_ID]?.lastSequence).toBe(6);
  });

  it('works when the journal had recorded nothing yet', async () => {
    const host = resumeHost({
      replay: [backendEvent(0, 'run.created'), toolRequested(1, 'first'), toolStarted(2, 'first')],
      afterResult: [toolCompleted(3, 'first'), backendEvent(4, 'run.completed')],
      state: newWindowState(),
    });

    await host.recover(resumableJournal(-1));

    expect(host.execute).toHaveBeenCalledTimes(1);
    expect(host.state.snapshot.runtime.runs[RUN_ID]).toMatchObject({
      status: 'completed',
      lastSequence: 4,
    });
    expect(host.backend.cancelRuntime).not.toHaveBeenCalled();
  });
});
