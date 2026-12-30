import type {
  AnswerColumnAlign,
  AnswerRichListItem,
  AnswerRichPart,
} from './answer-rich-view.types';

/** The drawn rich parts, by the number in their placeholder. */
export type PlacedParts = readonly AnswerRichPart[];

export interface ListMarker {
  readonly ordered: boolean;
  readonly start: number;
  readonly nested: boolean;
  readonly text: string;
}

export interface ReadBlock {
  readonly part: AnswerRichPart;
  /** The first line after the block. */
  readonly next: number;
}

export interface TableOpening {
  readonly align: readonly AnswerColumnAlign[];
  readonly header: readonly string[];
}

export interface ReadInline {
  readonly part: AnswerRichPart;
  /** How much of the text the part was read from. */
  readonly length: number;
}

export interface ReadItem {
  readonly item: AnswerRichListItem;
  /** The first line after the item. */
  readonly next: number;
}
