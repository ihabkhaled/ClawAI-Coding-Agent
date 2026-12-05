import { describe, expect, it } from 'vitest';

import { decideGoalLoopStep, parseGoalLoopLimits } from '../../src/core/goal-loop';

import type { GoalLoopLimits, GoalLoopUsage } from '../../src/core/goal-loop.types';

const zeroUsage: GoalLoopUsage = { elapsedMs: 0, spendMicroUsd: 0, turnsUsed: 0 };

function limitsWith(overrides: Partial<GoalLoopLimits> = {}): GoalLoopLimits {
  return { maxSpendMicroUsd: 1_000_000, maxTurns: 10, maxWallClockMs: 600_000, ...overrides };
}

describe('parseGoalLoopLimits', () => {
  it('accepts turns, minutes and dollars, and converts them to the loop units', () => {
    const result = parseGoalLoopLimits({ minutes: 5, spendUsd: 2, turns: 10 });

    expect(result).toEqual({
      limits: { maxSpendMicroUsd: 2_000_000, maxTurns: 10, maxWallClockMs: 300_000 },
      valid: true,
    });
  });

  it('refuses a turn limit of zero, rather than a run with no turns at all', () => {
    expect(parseGoalLoopLimits({ minutes: 5, spendUsd: 2, turns: 0 })).toMatchObject({
      valid: false,
    });
  });

  it('refuses a turn limit above what the runtime budget can ever hold', () => {
    expect(parseGoalLoopLimits({ minutes: 5, spendUsd: 2, turns: 101 })).toMatchObject({
      valid: false,
    });
  });

  it('refuses a time limit of zero minutes', () => {
    expect(parseGoalLoopLimits({ minutes: 0, spendUsd: 2, turns: 5 })).toMatchObject({
      valid: false,
    });
  });

  it('refuses a spend limit below the floor, which would end the run before it starts', () => {
    expect(parseGoalLoopLimits({ minutes: 5, spendUsd: 0.0001, turns: 5 })).toMatchObject({
      valid: false,
    });
  });

  it('refuses a spend limit above the ceiling', () => {
    expect(parseGoalLoopLimits({ minutes: 5, spendUsd: 1_000, turns: 5 })).toMatchObject({
      valid: false,
    });
  });
});

describe('decideGoalLoopStep', () => {
  it('continues while a check is open and no budget is exhausted', () => {
    const decision = decideGoalLoopStep({
      limits: limitsWith(),
      openCheckCount: 2,
      stopRequested: false,
      usage: zeroUsage,
    });

    expect(decision).toEqual({ outcome: 'continue' });
  });

  it('stops as met once every check is settled', () => {
    const decision = decideGoalLoopStep({
      limits: limitsWith(),
      openCheckCount: 0,
      stopRequested: false,
      usage: zeroUsage,
    });

    expect(decision).toEqual({ outcome: 'stop-met' });
  });

  it('stops on the turn budget before the time or spend budget', () => {
    const decision = decideGoalLoopStep({
      limits: limitsWith({ maxTurns: 3 }),
      openCheckCount: 1,
      stopRequested: false,
      usage: { ...zeroUsage, turnsUsed: 3 },
    });

    expect(decision).toEqual({ exhausted: 'turns', outcome: 'stop-budget' });
  });

  it('stops on the time budget once the wall clock is exhausted', () => {
    const decision = decideGoalLoopStep({
      limits: limitsWith({ maxWallClockMs: 60_000 }),
      openCheckCount: 1,
      stopRequested: false,
      usage: { ...zeroUsage, elapsedMs: 60_000 },
    });

    expect(decision).toEqual({ exhausted: 'time', outcome: 'stop-budget' });
  });

  it('stops on the spend budget once it is exhausted', () => {
    const decision = decideGoalLoopStep({
      limits: limitsWith({ maxSpendMicroUsd: 500 }),
      openCheckCount: 1,
      stopRequested: false,
      usage: { ...zeroUsage, spendMicroUsd: 500 },
    });

    expect(decision).toEqual({ exhausted: 'spend', outcome: 'stop-budget' });
  });

  it('a requested stop wins over an exhausted budget and over every check being met', () => {
    const decision = decideGoalLoopStep({
      limits: limitsWith({ maxTurns: 1 }),
      openCheckCount: 0,
      stopRequested: true,
      usage: { ...zeroUsage, turnsUsed: 1 },
    });

    expect(decision).toEqual({ outcome: 'stop-stopped' });
  });
});
