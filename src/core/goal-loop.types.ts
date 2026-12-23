/** The three limits goal mode requires before a run may start. */
export interface GoalLoopLimits {
  readonly maxTurns: number;
  readonly maxWallClockMs: number;
  readonly maxSpendMicroUsd: number;
}

/** What a goal-mode run has used of its three limits so far. */
export interface GoalLoopUsage {
  readonly turnsUsed: number;
  readonly elapsedMs: number;
  readonly spendMicroUsd: number;
}

/** The raw, unvalidated limits a user typed into the panel. */
export interface GoalLoopLimitsInput {
  readonly turns: number;
  readonly minutes: number;
  readonly spendUsd: number;
}

/** Which required limit was refused, so the host can say so in the user's language. */
export type GoalLoopLimitProblem = 'minutes' | 'spend' | 'turns';

export type GoalLoopLimitsResult =
  | { readonly valid: true; readonly limits: GoalLoopLimits }
  | {
      readonly valid: false;
      readonly problem: GoalLoopLimitProblem;
      readonly refusal: string;
    };

/** Which of the three limits ended the run. */
export type GoalLoopBudgetKind = 'spend' | 'time' | 'turns';

export type GoalLoopDecision =
  | { readonly outcome: 'continue' }
  | { readonly outcome: 'stop-met' }
  | { readonly outcome: 'stop-budget'; readonly exhausted: GoalLoopBudgetKind }
  | { readonly outcome: 'stop-stopped' };
