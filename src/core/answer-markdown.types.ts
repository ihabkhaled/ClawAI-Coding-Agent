import type { AnswerRichListItem, AnswerRichPart } from './answer-rich-view.types';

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

export interface ReadItem {
  readonly item: AnswerRichListItem;
  /** The first line after the item. */
  readonly next: number;
}
