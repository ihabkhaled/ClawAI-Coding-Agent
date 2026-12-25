import type { GoalCheckCommand, GoalCheckInput } from '../core/goal-check.types';
import type { GoalLoopLimitProblem, GoalLoopLimitsInput } from '../core/goal-loop.types';
import type { GoalSpendReading } from '../core/goal-spend.types';
import type { GoalModeStatus } from './goal-mode-service';

/** The panel a goal was started from. */
export interface GoalOrigin {
  readonly sessionId: string;
  readonly threadId?: string;
}

/** The conversation every turn of a goal runs in. */
export interface GoalConversation {
  readonly sessionId: string;
  readonly threadId: string;
}

/** `ended` is a run somebody stopped or refused; it is not started again. */
export type GoalTurnOutcome = 'completed' | 'ended' | 'failed';

export type GoalCheckResult =
  | { readonly kind: 'passed' }
  | { readonly kind: 'failed'; readonly detail: string }
  /** The policy, a hook or the user said no. Another turn would only ask again. */
  | { readonly kind: 'refused' };

/** Why a goal is interrupted from outside its own loop. */
export type GoalInterrupt =
  'boundary' | 'reload' | 'spend' | 'spend-unreadable' | 'stopped' | 'time';

export type GoalEndReason =
  GoalInterrupt | 'check-refused' | 'met' | 'run-ended' | 'spend-unreadable' | 'turns';

export type GoalPhase = 'checking' | 'running' | 'waiting';

export interface GoalModeView {
  readonly runId: string;
  readonly status: GoalModeStatus;
  /** Set when tokens were used and the server reported no cost: the spend is unknown. */
  readonly unpricedTokens?: number;
  readonly state: GoalPhase | GoalEndReason;
}

export interface GoalRunRequest {
  readonly statement: string;
  readonly checks: readonly GoalCheckInput[];
  readonly limits: GoalLoopLimitsInput;
  readonly origin: GoalOrigin;
}

export type GoalStartProblem = GoalLoopLimitProblem | 'busy' | 'command' | 'goal';

export type GoalRunStart =
  | { readonly started: true; readonly finished: Promise<GoalEndReason> }
  | { readonly started: false; readonly problem: GoalStartProblem };

/** Everything the loop needs from the editor. */
export interface GoalModeRunnerPorts {
  openConversation(statement: string, origin: GoalOrigin): Promise<GoalConversation>;
  /** Must cancel its run when the signal aborts. */
  runTurn(
    prompt: string,
    conversation: GoalConversation,
    signal: AbortSignal,
  ): Promise<GoalTurnOutcome>;
  runCheck(command: GoalCheckCommand, signal: AbortSignal): Promise<GoalCheckResult>;
  readSpend(): Promise<GoalSpendReading>;
  /** Tells the user, once per goal, when the spend limit can never be reached. */
  announceFreeSpend?(): Promise<void>;
  publish(view: GoalModeView): void;
  failed(error: unknown): void;
}
