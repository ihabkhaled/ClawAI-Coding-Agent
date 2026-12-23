/** The bounded code around the cursor, with `\n` line ends. */
export interface InlineCompletionWindow {
  readonly before: string;
  readonly after: string;
  /** Characters of the whole file before the cursor, so typing on can be recognised. */
  readonly offset: number;
}

/** Why code at the cursor is not sent. */
export type InlineCompletionRefusal =
  'binary' | 'empty' | 'line-too-long' | 'mid-word' | 'too-large';

export interface InlineCompletionCacheKey {
  readonly document: string;
  readonly modelKey: string;
  readonly window: InlineCompletionWindow;
}

export interface InlineCompletionUsage {
  /** Local calendar day, `YYYY-MM-DD`. */
  readonly day: string;
  readonly count: number;
}
