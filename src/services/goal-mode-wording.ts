import { formatMicroUsd } from '../core/account-usage';

import type { GoalLoopDecision } from '../core/goal-loop.types';
import type { GoalModeStatusMessage } from '../webview/goal-mode-markup.types';
import type { GoalModeStatus } from './goal-mode-service';

function outcomeOf(decision: GoalLoopDecision): GoalModeStatusMessage['outcome'] {
  return decision.outcome;
}

/**
 * Turns a `GoalModeStatus` (raw numbers, core-only) into the message the
 * panel is allowed to render. The spend amounts are formatted here, in the
 * host, because `src/webview/` may never compute or format a money amount
 * (F108) — the panel only ever displays the string it is given.
 */
export function toGoalModeStatusPayload(
  runId: string,
  status: GoalModeStatus,
  decision: GoalLoopDecision,
  locale: string,
): Omit<GoalModeStatusMessage, 'type'> {
  return {
    runId,
    statement: status.goal.statement,
    checks: status.goal.checks.map((check) => ({
      id: check.id,
      text: check.text,
      state: check.state,
    })),
    usage: {
      turnsUsed: status.usage.turnsUsed,
      elapsedMs: status.usage.elapsedMs,
      spendDisplay: formatMicroUsd(status.usage.spendMicroUsd, locale),
    },
    limits: {
      maxTurns: status.limits.maxTurns,
      maxWallClockMs: status.limits.maxWallClockMs,
      spendLimitDisplay: formatMicroUsd(status.limits.maxSpendMicroUsd, locale),
    },
    outcome: outcomeOf(decision),
  };
}
