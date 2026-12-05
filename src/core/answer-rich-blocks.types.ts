/** A rich block an answer can contain: an offline-rendered diagram or a math expression. */
export type AnswerRichBlockKind = 'math-block' | 'mermaid';

/** One fenced ```mermaid or `$$...$$` block found in an answer, with its raw, untouched source. */
export interface AnswerRichBlock {
  readonly kind: AnswerRichBlockKind;
  readonly source: string;
}

/** A run of answer text that is not a rich block; rendered as plain text, escaped by the caller. */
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
