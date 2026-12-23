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
 * Only what can be known: the panel holds the text of the messages and the
 * answers, and everything else in the total (files, tool output, instructions,
 * earlier messages sent again) arrives as one number that nothing splits.
 * Fixed rather than a free string: every category needs its own translated
 * label in the markup.
 */
export type ContextMeterCategory = 'messages' | 'answers' | 'rest';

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

/** The size of the conversation's own text, in UTF-8 bytes, as the panel holds it. */
export interface ContextTextSize {
  readonly messageBytes: number;
  readonly answerBytes: number;
}
