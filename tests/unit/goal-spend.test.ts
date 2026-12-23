import { describe, expect, it } from 'vitest';

import {
  advanceGoalSpendMeter,
  goalSpendMicroUsd,
  startGoalSpendMeter,
} from '../../src/core/goal-spend';

import type { GoalSpendReading } from '../../src/core/goal-spend.types';

function tokens(used: number, periodKey = '2026-12'): GoalSpendReading {
  return { tokens: { used, periodKey } };
}

function credit(used: number, grantMicroUsd: number, purchasedMicroUsd: number): GoalSpendReading {
  return { ...tokens(used), wallet: { grantMicroUsd, purchasedMicroUsd, periodKey: '2026-12' } };
}

/** The spend after the first reading and every one that follows it. */
function spentOver(first: GoalSpendReading, ...rest: GoalSpendReading[]): number | undefined {
  let meter = startGoalSpendMeter(first);
  for (const reading of rest) {
    const next = advanceGoalSpendMeter(meter, reading);
    if (next === undefined) return undefined;
    meter = next;
  }
  return goalSpendMicroUsd(meter);
}

describe('goal spend meter', () => {
  it('starts at nothing, whatever the account used before', () => {
    expect(spentOver(credit(5_000, 900, 300))).toBe(0);
  });

  it('counts the tokens used since the start', () => {
    expect(spentOver(tokens(5_000), tokens(5_700))).toBe(700);
  });

  it('gives back a reservation that settled lower', () => {
    expect(spentOver(tokens(0), tokens(10_000), tokens(2_000))).toBe(2_000);
  });

  it('keeps counting across a month change', () => {
    expect(spentOver(tokens(900), tokens(1_000), tokens(50, '2027-01'))).toBe(150);
  });

  it('takes the larger of tokens and credit, not their sum', () => {
    expect(spentOver(credit(0, 1_000, 500), credit(300, 600, 400))).toBe(500);
  });

  it('does not let a top-up hide what was spent', () => {
    const topUp = [credit(0, 0, 500), credit(0, 0, 100), credit(0, 0, 9_100)] as const;

    expect(spentOver(...topUp)).toBe(400);
    expect(spentOver(...topUp, credit(0, 0, 9_000))).toBe(500);
  });

  it('refuses to compare readings when the wallet appears or goes away', () => {
    expect(spentOver(tokens(0), credit(0, 1, 1))).toBeUndefined();
    expect(spentOver(credit(0, 1, 1), tokens(0))).toBeUndefined();
  });
});
