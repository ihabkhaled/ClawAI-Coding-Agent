import type { DiagramPicture } from './diagram.types';
import type { MathNode } from './tex-math.types';

/** One piece of a finished answer, ready for the panel to draw without parsing anything. */
export type AnswerRichPart =
  | { readonly kind: 'text'; readonly text: string }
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
