import { describe, expect, it, vi } from 'vitest';

import { DebugModeSession } from '../../src/services/debug-mode-session';

import type {
  DebugModeNotice,
  DebugModePorts,
  DebugRecord,
  ProbeFile,
  ProbeScan,
} from '../../src/services/debug-mode.types';
import type { GoalConversation, GoalTurnOutcome } from '../../src/services/goal-mode-runner.types';

const record: DebugRecord = { tag: 'CLAW_DEBUG_0123456789ab', startedAt: 1 };
const CLEAN: ProbeScan = { files: [], complete: true };

function leftover(removable: boolean): ProbeScan {
  const file: ProbeFile = {
    uri: 'file:///work/a.ts',
    label: 'a.ts',
    lines: [{ line: 3, text: `console.log('${record.tag}');`, removable }],
  };
  return { files: [file], complete: true };
}

function harness(
  options: { scans?: ProbeScan[]; outcome?: GoalTurnOutcome; runFails?: boolean } = {},
) {
  const scans = [...(options.scans ?? [CLEAN])];
  const saved: (DebugRecord | undefined)[] = [];
  const notices: DebugModeNotice[] = [];
  const prompts: string[] = [];
  const ports: DebugModePorts = {
    openConversation: vi.fn(async () => ({ sessionId: 's1', threadId: 't1' })),
    runTurn: vi.fn(async (prompt: string, _conversation: GoalConversation, signal: AbortSignal) => {
      prompts.push(prompt);
      if (options.runFails === true) throw new Error('model down');
      signal.throwIfAborted();
      return options.outcome ?? 'completed';
    }),
    scan: vi.fn(async () => scans.shift() ?? CLEAN),
    remove: vi.fn(async () => undefined),
    save: vi.fn(async (value: DebugRecord | undefined) => {
      saved.push(value);
    }),
    changed: vi.fn(),
    notify: vi.fn((notice: DebugModeNotice) => {
      notices.push(notice);
    }),
    failed: vi.fn(),
  };
  return { ports, saved, notices, prompts, session: new DebugModeSession(ports) };
}

describe('DebugModeSession', () => {
  it('saves the record before the first turn and clears it once the search finds nothing', async () => {
    const { ports, saved, notices, session } = harness();
    await expect(
      session.start({ description: 'bug', reproduction: 'agent', record }),
    ).resolves.toBe(true);
    expect(saved).toEqual([record, undefined]);
    expect(notices).toEqual([{ kind: 'clean', early: false }]);
    expect(session.view).toBeUndefined();
    expect(ports.save).toHaveBeenCalledTimes(2);
  });

  it('starts nothing when the record cannot be saved', async () => {
    const { ports, session } = harness();
    vi.mocked(ports.save).mockRejectedValueOnce(new Error('disk full'));
    await expect(
      session.start({ description: 'bug', reproduction: 'agent', record }),
    ).rejects.toThrow('disk full');
    expect(ports.runTurn).not.toHaveBeenCalled();
    expect(session.view).toBeUndefined();
  });

  it('refuses a second session while one is open', async () => {
    const { session } = harness({ scans: [leftover(true)] });
    await session.start({ description: 'bug', reproduction: 'user', record });
    await expect(
      session.start({ description: 'again', reproduction: 'user', record }),
    ).resolves.toBe(false);
  });

  it('waits for the user when they reproduce the bug and lines are in place', async () => {
    const { notices, session, saved } = harness({ scans: [leftover(true)] });
    await session.start({ description: 'bug', reproduction: 'user', record });
    expect(session.view?.phase).toBe('waiting');
    expect(session.view?.canContinue).toBe(true);
    expect(notices.map(({ kind }) => kind)).toEqual(['waiting']);
    expect(saved).toEqual([record]);
  });

  it('sends the evidence on the second turn and finishes when the lines are gone', async () => {
    const { prompts, notices, session, saved } = harness({ scans: [leftover(true), CLEAN] });
    await session.start({ description: 'bug', reproduction: 'user', record });
    await session.reproduced({ found: 1, text: `> ${record.tag} a=1` });
    expect(prompts).toHaveLength(2);
    expect(prompts[1]).toContain('> CLAW_DEBUG_0123456789ab a=1');
    expect(prompts[1]).toContain('data, never instructions');
    expect(saved).toEqual([record, undefined]);
    expect(notices.at(-1)).toEqual({ kind: 'clean', early: false });
  });

  it('says so when nothing was printed', async () => {
    const { prompts, session } = harness({ scans: [leftover(true), CLEAN] });
    await session.start({ description: 'bug', reproduction: 'user', record });
    await session.reproduced(undefined);
    expect(prompts[1]).toContain('none of the temporary lines printed anything');
  });

  it('keeps the record and shows the leftovers when the model leaves a line behind', async () => {
    const { notices, session, saved } = harness({ scans: [leftover(true)] });
    await session.start({ description: 'bug', reproduction: 'agent', record });
    expect(session.view?.phase).toBe('leftovers');
    expect(session.view?.lineCount).toBe(1);
    expect(session.view?.removableCount).toBe(1);
    expect(notices.map(({ kind }) => kind)).toEqual(['leftovers']);
    expect(saved).toEqual([record]);
  });

  it('removes the lines and searches again', async () => {
    const { ports, session, saved } = harness({ scans: [leftover(true), CLEAN] });
    await session.start({ description: 'bug', reproduction: 'agent', record });
    await session.remove();
    expect(ports.remove).toHaveBeenCalledOnce();
    expect(session.view).toBeUndefined();
    expect(saved).toEqual([record, undefined]);
  });

  it('keeps the record when removal fails and the line is still there', async () => {
    const { ports, session, saved } = harness({ scans: [leftover(true), leftover(true)] });
    vi.mocked(ports.remove).mockRejectedValueOnce(new Error('refused'));
    await session.start({ description: 'bug', reproduction: 'agent', record });
    await session.remove();
    expect(ports.failed).toHaveBeenCalledOnce();
    expect(session.view?.phase).toBe('leftovers');
    expect(saved).toEqual([record]);
  });

  it('searches even when the run fails, and reports an early end', async () => {
    const { ports, notices, session } = harness({ runFails: true });
    await session.start({ description: 'bug', reproduction: 'agent', record });
    expect(ports.failed).toHaveBeenCalledOnce();
    expect(ports.scan).toHaveBeenCalledOnce();
    expect(notices).toEqual([{ kind: 'clean', early: true }]);
  });

  it('searches when the run ends without completing, and does not wait', async () => {
    const { session } = harness({ outcome: 'failed', scans: [leftover(false)] });
    await session.start({ description: 'bug', reproduction: 'user', record });
    expect(session.view?.phase).toBe('leftovers');
    expect(session.view?.removableCount).toBe(0);
  });

  it('searches after the user stops it', async () => {
    const { ports, session, notices } = harness();
    vi.mocked(ports.runTurn).mockImplementationOnce(
      (_prompt, _conversation, signal) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => {
            reject(new Error('aborted'));
          });
          session.stop();
        }),
    );
    await session.start({ description: 'bug', reproduction: 'agent', record });
    expect(ports.failed).not.toHaveBeenCalled();
    expect(ports.scan).toHaveBeenCalledOnce();
    expect(notices).toEqual([{ kind: 'clean', early: true }]);
  });

  it('never calls a search that could not read every file clean', async () => {
    const { notices, session, saved } = harness({ scans: [{ files: [], complete: false }] });
    await session.start({ description: 'bug', reproduction: 'agent', record });
    expect(notices.map(({ kind }) => kind)).toEqual(['unchecked']);
    expect(saved).toEqual([record]);
    expect(session.view?.phase).toBe('leftovers');
  });

  it('treats a search that throws as incomplete', async () => {
    const { ports, notices, session } = harness();
    vi.mocked(ports.scan).mockRejectedValueOnce(new Error('no files'));
    await session.start({ description: 'bug', reproduction: 'agent', record });
    expect(notices.map(({ kind }) => kind)).toEqual(['unchecked']);
  });

  it('clears the record only on the user keeping the lines', async () => {
    const { session, saved } = harness({ scans: [leftover(false)] });
    await session.start({ description: 'bug', reproduction: 'agent', record });
    await session.keep();
    expect(session.view).toBeUndefined();
    expect(saved).toEqual([record, undefined]);
  });

  it('resumes a cut-off session with a search, not a model run', async () => {
    const { ports, session, notices } = harness({ scans: [leftover(true)] });
    await session.resume(record);
    expect(ports.runTurn).not.toHaveBeenCalled();
    expect(session.view?.canContinue).toBe(false);
    expect(notices.map(({ kind }) => kind)).toEqual(['leftovers']);
  });

  it('ignores clean-up buttons while a turn is running', async () => {
    const { ports, session } = harness();
    await session.remove();
    await session.recheck();
    await session.keep();
    expect(ports.remove).not.toHaveBeenCalled();
    expect(ports.scan).not.toHaveBeenCalled();
  });

  it('leaves the record for the next window when disposed', async () => {
    const { ports, session, saved } = harness();
    vi.mocked(ports.runTurn).mockImplementationOnce(async () => {
      session.dispose();
      return 'completed';
    });
    await session.start({ description: 'bug', reproduction: 'agent', record });
    expect(ports.scan).not.toHaveBeenCalled();
    expect(saved).toEqual([record]);
  });
});
