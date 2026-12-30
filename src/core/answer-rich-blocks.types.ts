/** A rich block an answer can contain: a chart, a diagram, a formula on its own, or a formula inside a sentence. */
export type AnswerRichBlockKind = 'chart' | 'math-block' | 'math-inline' | 'mermaid';

/** One fenced ```mermaid, `$$...$$`, `\[...\]` or `\(...\)` block found in an answer, with its raw source. */
export interface AnswerRichBlock {
  readonly kind: AnswerRichBlockKind;
  readonly source: string;
}

/** A run of answer text that is not a rich block; shown as plain text. */
export interface AnswerTextSegment {
  readonly kind: 'text';
  readonly text: string;
}

export type AnswerSegment = AnswerRichBlock | AnswerTextSegment;

/** The ordered segments of an answer after extracting its rich blocks, plus how many were found. */
export interface ParsedAnswerRichContent {
  readonly segments: readonly AnswerSegment[];
  readonly richBlockCount: number;
}

/** What one opener in the answer turned out to be. `end` is the first character after it. */
export interface AnswerBlockMatch {
  readonly end: number;
  readonly block?: AnswerRichBlock;
}
