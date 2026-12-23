/** Which run guard tripped. `spend` is the command line's own `--max-spend`; the SDK never sets it. */
export type RunBudgetKind = 'tool-calls' | 'duration' | 'spend';

/** A guard that stopped the run: `limit` is a call count, milliseconds for `duration`, or micro-dollars for `spend`. */
export interface RunBudgetTrip {
  readonly budget: RunBudgetKind;
  readonly limit: number;
}

export interface RunBudgetLimits {
  readonly maxToolCalls?: number | undefined;
  readonly maxDurationMs?: number | undefined;
}
