import type { RunBudget } from '../core/runtime/runtime-tool-contracts';

/** The chat extra this feature talks through. */
export const GOAL_MODE_EXTRA_ID = 'goal-mode';

/** Set while a goal runs. Found at activation, it means the window went away under one. */
export const GOAL_MODE_ACTIVE_KEY = 'clawAI.goalMode.active';

/** The sidebar view's session id; it holds no conversation of its own. */
export const GOAL_MODE_SIDEBAR_SESSION = 'sidebar';

/** How often a long turn's time and spend are looked at. Ends with the goal's own time limit. */
export const GOAL_SPEND_POLL_MS = 30_000;

/**
 * Failed spend readings in a row, halfway through a turn, after which the goal ends. The spend is
 * then unknown, and unknown is not zero (the command line stops after the same number).
 */
// invariant(safety): a goal that cannot see its spend cannot hold its dollar limit.
export const GOAL_MAX_FAILED_SPEND_READS = 3;

/** One failed turn is retried; a second in a row ends the goal. */
export const GOAL_MAX_FAILED_TURNS = 2;

export const GOAL_CHECK_TIMEOUT_MS = 600_000;
/** Small on purpose: a noisy command that passed must still fit in one tool result. */
export const GOAL_CHECK_OUTPUT_BYTES = 8_192;
/** The end of the output, where a failing command says why. */
export const GOAL_CHECK_DETAIL_CHARACTERS = 3_000;

/** One check is one command: no model turn, no second call. */
export const GOAL_CHECK_BUDGET: RunBudget = {
  maxModelTurns: 1,
  maxToolCalls: 1,
  maxToolRounds: 1,
  maxRepairAttempts: 0,
  maxRuntimeMs: 7_200_000,
  maxOutputBytes: 1_048_576,
  maxToolResultBytes: 1_048_576,
};
