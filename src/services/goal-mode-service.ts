import { decideGoalLoopStep, parseGoalLoopLimits } from '../core/goal-loop';
import { declareGoal, openChecks, resolveCheck } from '../core/run-goal';

import type {
  GoalLoopDecision,
  GoalLoopLimitProblem,
  GoalLoopLimits,
  GoalLoopLimitsInput,
  GoalLoopUsage,
} from '../core/goal-loop.types';
import type { RunGoal } from '../core/run-goal.types';

export type GoalModeStartResult =
  | { readonly started: true; readonly checks: readonly { id: string; text: string }[] }
  | {
      readonly started: false;
      /** `goal` is a statement or check list that could not be declared. */
      readonly problem: GoalLoopLimitProblem | 'goal';
      readonly refusal: string;
    };

export interface GoalModeStatus {
  readonly goal: RunGoal;
  readonly limits: GoalLoopLimits;
  readonly usage: GoalLoopUsage;
}

interface GoalModeRun {
  goal: RunGoal;
  readonly limits: GoalLoopLimits;
  usage: GoalLoopUsage;
  stopRequested: boolean;
}

const zeroUsage: GoalLoopUsage = { elapsedMs: 0, spendMicroUsd: 0, turnsUsed: 0 };

/**
 * Owns one goal-mode run per run id: its checks, its turn/time/spend budget,
 * and whether the user asked it to stop.
 *
 * The model never calls into this service. It can read the checks through the
 * existing `runtime.goal` `status` operation, but nothing here gives it a
 * path to declare, resolve or waive one — that is the difference between an
 * ordinary goal and goal mode: the user set the test, and only the user's own
 * stop, or the checks actually passing, ends the run early.
 */
export class GoalModeService {
  private readonly runs = new Map<string, GoalModeRun>();

  /** Declares the goal and validates the three required limits, together. */
  start(
    runId: string,
    statement: string,
    checks: readonly string[],
    rawLimits: GoalLoopLimitsInput,
  ): GoalModeStartResult {
    const parsedLimits = parseGoalLoopLimits(rawLimits);
    if (!parsedLimits.valid) {
      return { started: false, problem: parsedLimits.problem, refusal: parsedLimits.refusal };
    }
    const declared = declareGoal(this.runs.get(runId)?.goal, statement, checks);
    if (!declared.declared) {
      return { started: false, problem: 'goal', refusal: declared.refusal };
    }
    this.runs.set(runId, {
      goal: declared.goal,
      limits: parsedLimits.limits,
      stopRequested: false,
      usage: zeroUsage,
    });
    return {
      started: true,
      checks: declared.goal.checks.map((check) => ({ id: check.id, text: check.text })),
    };
  }

  /**
   * One model turn finished. Records what it cost and how long the run has
   * run, then decides whether the loop goes on. `undefined` means this run id
   * never started goal mode, or already ended it.
   */
  recordTurn(
    runId: string,
    turnSpendMicroUsd: number,
    elapsedMs: number,
  ): GoalLoopDecision | undefined {
    const run = this.runs.get(runId);
    if (run === undefined) return undefined;
    run.usage = { ...run.usage, turnsUsed: run.usage.turnsUsed + 1 };
    return this.recordUsage(runId, turnSpendMicroUsd, elapsedMs);
  }

  /** Time and spend moved on without a turn ending, such as halfway through a long one. */
  recordUsage(
    runId: string,
    addedSpendMicroUsd: number,
    elapsedMs: number,
  ): GoalLoopDecision | undefined {
    const run = this.runs.get(runId);
    if (run === undefined) return undefined;
    run.usage = {
      elapsedMs,
      spendMicroUsd: run.usage.spendMicroUsd + Math.max(0, addedSpendMicroUsd),
      turnsUsed: run.usage.turnsUsed,
    };
    return decideGoalLoopStep({
      limits: run.limits,
      openCheckCount: openChecks(run.goal).length,
      stopRequested: run.stopRequested,
      usage: run.usage,
    });
  }

  /**
   * What the host found when it ran a check, or what the user answered.
   *
   * A failed result opens the check again: a later turn can break what an
   * earlier one fixed, and the run is held to the last result, not the best.
   */
  recordCheck(runId: string, checkId: string, passed: boolean, evidence: string): void {
    const run = this.runs.get(runId);
    if (run === undefined) return;
    const reopened: RunGoal = {
      statement: run.goal.statement,
      checks: run.goal.checks.map((check) =>
        check.id === checkId ? { id: check.id, text: check.text, state: 'open' as const } : check,
      ),
    };
    const resolved = passed ? resolveCheck(reopened, checkId, 'met', evidence) : undefined;
    run.goal = resolved?.resolved === true ? resolved.goal : reopened;
  }

  /**
   * The user's stop. Takes effect at once — it does not wait for a model turn
   * to finish, because a run that is still going is exactly what "at once"
   * has to interrupt.
   */
  requestStop(runId: string): GoalLoopDecision | undefined {
    const run = this.runs.get(runId);
    if (run === undefined) return undefined;
    run.stopRequested = true;
    return { outcome: 'stop-stopped' };
  }

  status(runId: string): GoalModeStatus | undefined {
    const run = this.runs.get(runId);
    if (run === undefined) return undefined;
    return { goal: run.goal, limits: run.limits, usage: run.usage };
  }

  /** Drops this run's goal-mode state, once it has ended. */
  clear(runId: string): void {
    this.runs.delete(runId);
  }
}
