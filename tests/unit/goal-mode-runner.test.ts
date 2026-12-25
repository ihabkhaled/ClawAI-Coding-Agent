import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GoalModeRunner } from '../../src/services/goal-mode-runner';
import { GOAL_SPEND_POLL_MS } from '../../src/services/goal-mode.constants';

import type { GoalSpendReading } from '../../src/core/goal-spend.types';
import type {
  GoalCheckResult,
  GoalEndReason,
  GoalModeRunnerPorts,
  GoalModeView,
  GoalRunRequest,
  GoalRunStart,
  GoalTurnOutcome,
} from '../../src/services/goal-mode-runner.types';

const conversation = { sessionId: 'session-1', threadId: 'thread-1' };
const failed: GoalCheckResult = { kind: 'failed', detail: 'Exit code 1.' };
const passed: GoalCheckResult = { kind: 'passed' };

function reading(used: number, spentCredit = 0): GoalSpendReading {
  return {
    tokens: { used, periodKey: '2026-12' },
    wallet: { grantMicroUsd: 5_000_000 - spentCredit, purchasedMicroUsd: 0, periodKey: '2026-12' },
  };
}

function harness() {
  const views: GoalModeView[] = [];
  const ports = {
    openConversation: vi.fn<GoalModeRunnerPorts['openConversation']>(async () => conversation),
    runTurn: vi.fn<GoalModeRunnerPorts['runTurn']>(async () => 'completed'),
    runCheck: vi.fn<GoalModeRunnerPorts['runCheck']>(async () => passed),
    readSpend: vi.fn<GoalModeRunnerPorts['readSpend']>(async () => reading(0)),
    publish: (view: GoalModeView) => {
      views.push(view);
    },
    failed: vi.fn<GoalModeRunnerPorts['failed']>(),
  };
  return { ports, runner: new GoalModeRunner(ports), views };
}

function request(patch: Partial<GoalRunRequest> = {}): GoalRunRequest {
  return {
    statement: 'Fix login',
    checks: [{ kind: 'command', text: 'npm test' }],
    limits: { turns: 5, minutes: 10, spendUsd: 1 },
    origin: { sessionId: 'session-1' },
    ...patch,
  };
}

function finished(start: GoalRunStart): Promise<GoalEndReason> {
  if (!start.started) throw new Error(`The goal did not start: ${start.problem}`);
  return start.finished;
}

/** Never settles: a turn that is still going. */
function pending(): Promise<GoalTurnOutcome> {
  return new Promise(() => undefined);
}

const withPerson = request({
  checks: [
    { kind: 'command', text: 'npm test' },
    { kind: 'person', text: 'It looks right' },
  ],
});

describe('GoalModeRunner', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('says once, at the start, when the spend limit can never be reached', async () => {
    const { ports, runner } = harness();
    const announceFreeSpend = vi.fn(async () => Promise.resolve());
    Object.assign(ports, { announceFreeSpend });
    ports.runCheck.mockResolvedValueOnce(failed);

    await finished(runner.start(request()));

    expect(ports.runTurn).toHaveBeenCalledTimes(2);
    expect(announceFreeSpend).toHaveBeenCalledTimes(1);
  });

  it('holds the limit by the token count when no wallet was read', async () => {
    const { ports, runner } = harness();
    const tokens = (used: number) => ({ tokens: { used, periodKey: '2026-12' } });
    ports.readSpend.mockResolvedValueOnce(tokens(0)).mockResolvedValue(tokens(2_000_000));
    ports.runCheck.mockResolvedValue(failed);

    expect(await finished(runner.start(request()))).toBe('spend');
  });

  it.each([{ turns: 0 }, { minutes: 0 }])('does not start without %o', (patch) => {
    const { runner } = harness();

    const start = runner.start(
      request({ limits: { turns: 5, minutes: 10, spendUsd: 1, ...patch } }),
    );

    expect(start.started).toBe(false);
  });

  it('keeps taking turns in one conversation until the checks pass', async () => {
    const { ports, runner, views } = harness();
    ports.runCheck.mockResolvedValueOnce(failed);

    expect(await finished(runner.start(request()))).toBe('met');

    expect(ports.openConversation).toHaveBeenCalledTimes(1);
    expect(ports.runTurn).toHaveBeenCalledTimes(2);
    expect(ports.runTurn.mock.calls[1]?.[0]).toContain('Exit code 1.');
    expect(ports.runTurn.mock.calls[1]?.[1]).toEqual(conversation);
    expect(views.at(-1)).toMatchObject({ state: 'met', status: { usage: { turnsUsed: 2 } } });
    expect(runner.view).toBeUndefined();
  });

  it('runs exactly the command the user typed, on every turn', async () => {
    const { ports, runner } = harness();
    ports.runCheck.mockResolvedValueOnce(failed);

    await finished(runner.start(request()));

    const typed = { executable: 'npm', arguments: ['test'] };
    expect(ports.runCheck.mock.calls.map(([command]) => command)).toEqual([typed, typed]);
  });

  it('ends on the turn limit', async () => {
    const { ports, runner } = harness();
    ports.runCheck.mockResolvedValue(failed);
    const limits = { turns: 2, minutes: 10, spendUsd: 1 };

    expect(await finished(runner.start(request({ limits })))).toBe('turns');
    expect(ports.runTurn).toHaveBeenCalledTimes(2);
  });

  it('ends on the time limit in the middle of a turn, and aborts that turn', async () => {
    const { ports, runner } = harness();
    ports.runTurn.mockImplementation(pending);
    const end = finished(runner.start(request()));

    await vi.advanceTimersByTimeAsync(10 * 60_000);

    expect(await end).toBe('time');
    expect(ports.runTurn.mock.calls[0]?.[2].aborted).toBe(true);
  });

  it('ends on the spend limit after a turn', async () => {
    const { ports, runner, views } = harness();
    ports.runCheck.mockResolvedValue(failed);
    ports.readSpend.mockResolvedValueOnce(reading(500)).mockResolvedValue(reading(900, 1_000_000));

    expect(await finished(runner.start(request()))).toBe('spend');
    expect(views.at(-1)?.status.usage.spendMicroUsd).toBe(1_000_000);
  });

  it('ends on the spend limit in the middle of a long turn', async () => {
    const { ports, runner } = harness();
    ports.runTurn.mockImplementation(pending);
    ports.readSpend.mockResolvedValueOnce(reading(0)).mockResolvedValue(reading(100, 2_000_000));
    const end = finished(runner.start(request()));

    await vi.advanceTimersByTimeAsync(GOAL_SPEND_POLL_MS);

    expect(await end).toBe('spend');
    expect(ports.runTurn.mock.calls[0]?.[2].aborted).toBe(true);
  });

  it('counts the credit the server took, never one micro-dollar per token', async () => {
    const { ports, runner, views } = harness();
    ports.readSpend.mockResolvedValueOnce(reading(0)).mockResolvedValue(reading(5_000_000, 70_000));

    expect(await finished(runner.start(request()))).toBe('met');
    expect(views.at(-1)?.status.usage.spendMicroUsd).toBe(70_000);
    expect(views.at(-1)?.unpricedTokens).toBeUndefined();
  });

  it('says the cost is unknown when the server reports tokens and no cost', async () => {
    const { ports, runner, views } = harness();
    ports.readSpend.mockResolvedValueOnce(reading(0)).mockResolvedValue(reading(5_000_000));

    expect(await finished(runner.start(request()))).toBe('met');
    expect(views.at(-1)?.status.usage.spendMicroUsd).toBe(0);
    expect(views.at(-1)?.unpricedTokens).toBe(5_000_000);
  });

  it('never starts a turn when the spend cannot be read', async () => {
    const { ports, runner } = harness();
    ports.readSpend.mockRejectedValue(new Error('offline'));

    expect(await finished(runner.start(request()))).toBe('spend-unreadable');
    expect(ports.runTurn).not.toHaveBeenCalled();
  });

  it('stops at once, while a turn is still going', async () => {
    const { ports, runner, views } = harness();
    ports.runTurn.mockImplementation(pending);
    const end = finished(runner.start(request()));
    await vi.advanceTimersByTimeAsync(0);

    runner.interrupt('stopped');

    expect(await end).toBe('stopped');
    expect(ports.runTurn.mock.calls[0]?.[2].aborted).toBe(true);
    expect(ports.runCheck).not.toHaveBeenCalled();
    expect(views.at(-1)?.state).toBe('stopped');
  });

  it('does not start again a run the user stopped themselves', async () => {
    const { ports, runner } = harness();
    ports.runTurn.mockResolvedValue('ended');

    expect(await finished(runner.start(request()))).toBe('run-ended');
    expect(ports.runTurn).toHaveBeenCalledTimes(1);
  });

  it('retries one failed turn, and gives up after two in a row', async () => {
    const { ports, runner } = harness();
    ports.runTurn.mockResolvedValue('failed');
    ports.runCheck.mockResolvedValue(failed);

    expect(await finished(runner.start(request()))).toBe('run-ended');
    expect(ports.runTurn).toHaveBeenCalledTimes(2);
  });

  it('ends when a check is refused, instead of paying for turns that cannot pass', async () => {
    const { ports, runner } = harness();
    ports.runCheck.mockResolvedValue({ kind: 'refused' });

    expect(await finished(runner.start(request()))).toBe('check-refused');
    expect(ports.runTurn).toHaveBeenCalledTimes(1);
  });

  it('asks the user only when the commands pass, and passes their note on', async () => {
    const { ports, runner } = harness();
    ports.runCheck.mockResolvedValueOnce(failed);
    const end = finished(runner.start(withPerson));
    await vi.advanceTimersByTimeAsync(0);

    expect(ports.runTurn).toHaveBeenCalledTimes(2);
    expect(runner.view?.state).toBe('waiting');
    expect(runner.answer(false, 'The logo is missing')).toBe(true);
    await vi.advanceTimersByTimeAsync(0);

    expect(ports.runTurn.mock.calls[2]?.[0]).toContain('The logo is missing');
    expect(runner.answer(true, '')).toBe(true);
    expect(await end).toBe('met');
  });

  it('ignores an answer nobody asked for', async () => {
    const { ports, runner } = harness();
    ports.runTurn.mockImplementation(pending);
    const end = finished(runner.start(withPerson));
    await vi.advanceTimersByTimeAsync(0);

    expect(runner.answer(true, '')).toBe(false);
    runner.interrupt('stopped');
    expect(await end).toBe('stopped');
  });

  it.each([
    ['command', { checks: [{ kind: 'command' as const, text: 'npm test && true' }] }],
    ['turns', { limits: { turns: 0, minutes: 1, spendUsd: 1 } }],
    ['minutes', { limits: { turns: 1, minutes: 0, spendUsd: 1 } }],
    ['spend', { limits: { turns: 1, minutes: 1, spendUsd: 0 } }],
    ['goal', { statement: '  ' }],
  ])('refuses to start over a bad %s', (problem, patch) => {
    const { runner } = harness();

    expect(runner.start(request(patch))).toEqual({ started: false, problem });
    expect(runner.view).toBeUndefined();
  });

  it('runs one goal at a time', async () => {
    const { ports, runner } = harness();
    ports.runTurn.mockImplementation(pending);
    const end = finished(runner.start(request()));

    expect(runner.start(request())).toEqual({ started: false, problem: 'busy' });
    runner.interrupt('stopped');
    expect(await end).toBe('stopped');
  });
});
