/**
 * How many more runs the panel starts, on its own, after a run spends its step
 * allowance. Each one must have done real work, so a model going in circles
 * still stops.
 */
export const PANEL_AUTO_CONTINUE_MAX = 10;

/** The words of a budget ending that arrives as an error rather than an event. */
export const BUDGET_ENDING_MESSAGE_PATTERN =
  /RUNTIME_BUDGET_EXHAUSTED|allowed tool calls|exceeded its [a-z -]+ budget/u;
