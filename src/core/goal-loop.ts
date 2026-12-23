import {
  MAX_GOAL_LOOP_MINUTES,
  MAX_GOAL_LOOP_SPEND_MICRO_USD,
  MAX_GOAL_LOOP_TURNS,
  MIN_GOAL_LOOP_MINUTES,
  MIN_GOAL_LOOP_SPEND_MICRO_USD,
  MIN_GOAL_LOOP_TURNS,
} from './goal-loop.constants';

import type {
  GoalLoopDecision,
  GoalLoopLimits,
  GoalLoopLimitsInput,
  GoalLoopLimitsResult,
  GoalLoopUsage,
} from './goal-loop.types';

function microUsdFromDollars(spendUsd: number): number {
  return Math.round(spendUsd * 1_000_000);
}

/**
 * Validates the turn, time and spend limits a goal-mode run requires before
 * it may start.
 *
 * All three are required, and none is clamped to the nearest valid value: a
 * limit typed wrong is refused and corrected by the person who typed it, not
 * silently replaced by a number they never agreed to.
 */
export function parseGoalLoopLimits(input: GoalLoopLimitsInput): GoalLoopLimitsResult {
  if (
    !Number.isInteger(input.turns) ||
    input.turns < MIN_GOAL_LOOP_TURNS ||
    input.turns > MAX_GOAL_LOOP_TURNS
  ) {
    return {
      valid: false,
      problem: 'turns',
      refusal: `The turn limit must be a whole number between ${String(MIN_GOAL_LOOP_TURNS)} and ${String(MAX_GOAL_LOOP_TURNS)}.`,
    };
  }
  if (
    !Number.isFinite(input.minutes) ||
    input.minutes < MIN_GOAL_LOOP_MINUTES ||
    input.minutes > MAX_GOAL_LOOP_MINUTES
  ) {
    return {
      valid: false,
      problem: 'minutes',
      refusal: `The time limit must be between ${String(MIN_GOAL_LOOP_MINUTES)} and ${String(MAX_GOAL_LOOP_MINUTES)} minutes.`,
    };
  }
  const spendMicroUsd = microUsdFromDollars(input.spendUsd);
  if (
    !Number.isFinite(spendMicroUsd) ||
    spendMicroUsd < MIN_GOAL_LOOP_SPEND_MICRO_USD ||
    spendMicroUsd > MAX_GOAL_LOOP_SPEND_MICRO_USD
  ) {
    return {
      valid: false,
      problem: 'spend',
      refusal: `The spend limit must be between $${String(MIN_GOAL_LOOP_SPEND_MICRO_USD / 1_000_000)} and $${String(MAX_GOAL_LOOP_SPEND_MICRO_USD / 1_000_000)}.`,
    };
  }
  return {
    valid: true,
    limits: {
      maxTurns: input.turns,
      maxWallClockMs: Math.round(input.minutes * 60_000),
      maxSpendMicroUsd: spendMicroUsd,
    },
  };
}

/**
 * One step of the decision that keeps a goal-mode run going.
 *
 * The order is load-bearing. A stop the user asked for wins over everything
 * else, because it must work at once rather than wait for the next budget
 * check. Every check settled wins over a budget that happens to be exhausted
 * in the same step, so a run that finished its work is reported as done, not
 * as a run that ran out of money in the same instant it succeeded. Only then
 * does a budget end the run, turns before time before spend — the order a
 * person reading three counters would scan them in.
 */
export function decideGoalLoopStep(params: {
  readonly stopRequested: boolean;
  readonly openCheckCount: number;
  readonly limits: GoalLoopLimits;
  readonly usage: GoalLoopUsage;
}): GoalLoopDecision {
  if (params.stopRequested) return { outcome: 'stop-stopped' };
  if (params.openCheckCount === 0) return { outcome: 'stop-met' };
  if (params.usage.turnsUsed >= params.limits.maxTurns) {
    return { outcome: 'stop-budget', exhausted: 'turns' };
  }
  if (params.usage.elapsedMs >= params.limits.maxWallClockMs) {
    return { outcome: 'stop-budget', exhausted: 'time' };
  }
  if (params.usage.spendMicroUsd >= params.limits.maxSpendMicroUsd) {
    return { outcome: 'stop-budget', exhausted: 'spend' };
  }
  return { outcome: 'continue' };
}
