/**
 * How the composer's context meter should present the current window.
 *
 * `unknown` covers both an unreported context window and a routing mode the
 * router has not picked a model for yet (`AUTO` and the other router-selected
 * modes) — the meter never guesses a number for either case.
 */
export type ContextMeterState = 'ok' | 'tight' | 'over' | 'unknown';

/**
 * The fixed set of things a context meter can say are using the window.
 *
 * Fixed rather than a free string: every category needs its own translated
 * label in the markup, and a free string would let a caller invent a category
 * nothing in the panel knows how to show.
 */
export type ContextMeterCategory = 'systemPrompt' | 'tools' | 'history' | 'attachments' | 'other';

/** One category's share of the tokens already spent. */
export interface ContextMeterBreakdownItem {
  readonly category: ContextMeterCategory;
  readonly tokens: number;
}

/**
 * Everything the composer needs to draw the context meter for one
 * observation.
 *
 * `totalTokens` and `percent` are `null` exactly when `state` is `unknown` —
 * there is no window to measure against, so there is nothing to show a
 * fraction of. `breakdown` is the caller's accounting of what used the
 * tokens; an empty list means no breakdown was supplied, not that nothing
 * used any.
 */
export interface ContextMeterResult {
  readonly state: ContextMeterState;
  readonly usedTokens: number;
  readonly totalTokens: number | null;
  readonly percent: number | null;
  readonly offerCompaction: boolean;
  readonly breakdown: readonly ContextMeterBreakdownItem[];
}
