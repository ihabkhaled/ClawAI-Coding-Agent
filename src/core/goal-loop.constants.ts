/**
 * Bounds for the three limits goal mode requires before a run may start.
 *
 * None of the three has a default. A user who never set a turn, time or spend
 * limit has not agreed to one, so an unset limit is a refusal to start, not a
 * quiet fallback that runs forever or spends without a ceiling.
 *
 * The turn and time bounds match `maxModelTurns` and `maxRuntimeMs` in
 * `runtime-tool-contracts.ts` so a later wiring wave maps one limit onto the
 * other without reconciling two different ranges for the same thing.
 */
export const MIN_GOAL_LOOP_TURNS = 1;
export const MAX_GOAL_LOOP_TURNS = 100;

export const MIN_GOAL_LOOP_MINUTES = 1;
export const MAX_GOAL_LOOP_MINUTES = 120;

/**
 * Spend is counted in micro-USD: one weighted token is one micro-USD, so a
 * spend limit and a token budget are the same number under two names.
 */
export const MIN_GOAL_LOOP_SPEND_MICRO_USD = 10_000;
export const MAX_GOAL_LOOP_SPEND_MICRO_USD = 100_000_000;
