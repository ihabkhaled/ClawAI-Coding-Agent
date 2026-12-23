/** Zero-based character offsets; `end` is exclusive. */
export interface TextSpan {
  readonly start: number;
  readonly end: number;
}

/** One replacement in a document: what was removed at `offset`, and how much came in. */
export interface TextReplacement {
  readonly offset: number;
  readonly removed: number;
  readonly inserted: number;
}
