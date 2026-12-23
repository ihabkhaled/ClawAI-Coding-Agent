/** The MathML elements a formula is built from; the panel refuses to create any other. */
export type MathTag =
  | 'mfrac'
  | 'mi'
  | 'mn'
  | 'mo'
  | 'mover'
  | 'mroot'
  | 'mrow'
  | 'mspace'
  | 'msqrt'
  | 'msub'
  | 'msubsup'
  | 'msup'
  | 'mtable'
  | 'mtd'
  | 'mtext'
  | 'mtr'
  | 'munder'
  | 'munderover';

export interface MathNode {
  readonly tag: MathTag;
  readonly text?: string;
  readonly children?: readonly MathNode[];
  readonly attributes?: Readonly<Record<string, string>>;
}
