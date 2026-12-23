import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GoalModeRunner } from '../../src/services/goal-mode-runner';
import {
  GOAL_MAX_FAILED_SPEND_READS,
  GOAL_SPEND_POLL_MS,
} from '../../src/services/goal-mode.constants';

import type { GoalSpendReading } from '../../src/core/goal-spend.types';
import type {
  GoalEndReason,
  GoalModeRunnerPorts,
  GoalRunRequest,
  GoalRunStart,
  GoalTurnOutcome,
} from '../../src/services/goal-mode-runner.types';

const reading = (used: number): GoalSpendReading => ({ tokens: { used, periodKey: '2026-12' } });

function harness() {
  const ports = {
    openConversation: vi.fn<GoalModeRunnerPorts['openConversation']>(async () => ({
      sessionId: 'session-1',
      threadId: 'thread-1',
    })),
    runTurn: vi.fn<GoalModeRunnerPorts['runTurn']>(
      () => new Promise<GoalTurnOutcome>(() => undefined),
    ),
    runCheck: vi.fn<GoalModeRunnerPorts['runCheck']>(async () => ({ kind: 'passed' as const })),
    readSpend: vi.fn<GoalModeRunnerPorts['readSpend']>(async () => reading(0)),
    publish: vi.fn(),
    failed: vi.fn<GoalModeRunnerPorts['failed']>(),
  };
  return { ports, runner: new GoalModeRunner(ports) };
}

const request: GoalRunRequest = {
  statement: 'Fix login',
  checks: [{ kind: 'command', text: 'npm test' }],
  limits: { turns: 5, minutes: 10, spendUsd: 1 },
  origin: { sessionId: 'session-1' },
};

function finished(start: GoalRunStart): Promise<GoalEndReason> {
  if (!start.started) throw new Error(`The goal did not start: ${start.problem}`);
  return start.finished;
}

describe('a long turn does not run on with its spend unknown', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('ends the goal after the allowed number of failed readings in a row', async () => {
    const { ports, runner } = harness();
    ports.readSpend.mockResolvedValueOnce(reading(0)).mockRejectedValue(new Error('offline'));
    const end = finished(runner.start(request));

    await vi.advanceTimersByTimeAsync(GOAL_SPEND_POLL_MS * GOAL_MAX_FAILED_SPEND_READS);

    expect(await end).toBe('spend-unreadable');
    expect(ports.runTurn.mock.calls[0]?.[2].aborted).toBe(true);
  });

  it('keeps going when a reading works in between, because the count starts again', async () => {
    const { ports, runner } = harness();
    ports.readSpend
      .mockResolvedValueOnce(reading(0))
      .mockRejectedValueOnce(new Error('offline'))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(reading(0))
      .mockRejectedValueOnce(new Error('offline'))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(reading(0));
    const end = finished(runner.start(request));
    let settled = false;
    void end.then(() => {
      settled = true;
    });

    await vi.advanceTimersByTimeAsync(GOAL_SPEND_POLL_MS * 6);

    expect(settled).toBe(false);
    runner.interrupt('stopped');
    expect(await end).toBe('stopped');
  });
});
