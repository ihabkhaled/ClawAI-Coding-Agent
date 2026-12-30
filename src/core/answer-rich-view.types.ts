import type { DiagramPicture } from './diagram.types';
import type { MathNode } from './tex-math.types';
import type { TextDirection } from './text-direction.types';

export interface AnswerRichListItem {
  readonly children: readonly AnswerRichPart[];
  readonly nested: boolean;
  /** Set for a task: whether its box is ticked. */
  readonly task?: 'done' | 'open';
  readonly direction?: TextDirection;
}

export type AnswerColumnAlign = 'center' | 'end' | 'start';

export interface AnswerRichCell {
  readonly children: readonly AnswerRichPart[];
  readonly direction?: TextDirection;
}

/** One piece of a finished answer, ready for the panel to draw without parsing anything. */
export type AnswerRichPart =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'code'; readonly text: string }
  | {
      readonly kind: 'deleted' | 'emphasis' | 'paragraph' | 'quote' | 'strong';
      readonly children: readonly AnswerRichPart[];
      readonly direction?: TextDirection;
    }
  | {
      readonly kind: 'heading';
      readonly level: number;
      readonly children: readonly AnswerRichPart[];
      readonly direction?: TextDirection;
    }
  | {
      readonly kind: 'list';
      readonly ordered: boolean;
      readonly start: number;
      readonly items: readonly AnswerRichListItem[];
      readonly direction?: TextDirection;
    }
  /** A line across the answer. */
  | { readonly kind: 'rule' }
  /** A web address the host has checked; the panel asks the host to open it. */
  | {
      readonly kind: 'link';
      readonly href: string;
      /** The real host, when the link's own words name another one. */
      readonly host?: string;
      readonly children: readonly AnswerRichPart[];
      readonly direction?: TextDirection;
    }
  | {
      readonly kind: 'table';
      readonly align: readonly AnswerColumnAlign[];
      readonly head: readonly AnswerRichCell[];
      readonly rows: readonly (readonly AnswerRichCell[])[];
      readonly direction?: TextDirection;
    }
  /** A block this renderer does not draw, shown as code. */
  | { readonly kind: 'source'; readonly source: string }
  | {
      readonly kind: 'diagram';
      readonly source: string;
      /** The accessible name of the picture. */
      readonly name: string;
      /** The same content in words, one line per fact. */
      readonly description: readonly string[];
      readonly picture: DiagramPicture;
    }
  | {
      readonly kind: 'math';
      readonly display: boolean;
      readonly source: string;
      readonly nodes: readonly MathNode[];
    };

/** Already translated by the host; the view only fills them in. */
export interface AnswerRichWording {
  readonly chartName: (values: number) => string;
  readonly flowchartName: (steps: number, links: number) => string;
  readonly sequenceName: (participants: number, messages: number) => string;
  readonly connection: (from: string, to: string) => string;
  readonly labelledConnection: (from: string, to: string, label: string) => string;
}

export interface AnswerRichViewOptions {
  readonly wording: AnswerRichWording;
  /** Milliseconds; injected so the time limit can be tested. */
  readonly now: () => number;
}
