/** How a shape is painted. The panel maps each tone to one CSS class built from theme colours. */
export type DiagramTone =
  | 'arrow'
  | 'edge'
  | 'edge-dotted'
  | 'edge-thick'
  | 'frame'
  | 'label-box'
  | 'lifeline'
  | 'node'
  | 'note'
  | 'series-1'
  | 'series-2'
  | 'series-3'
  | 'series-4'
  | 'series-5'
  | 'series-6';

/** The only things a diagram can put on the screen. There is no link, image, script or style. */
export type DiagramShape =
  | {
      readonly kind: 'rect';
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
      readonly radius: number;
      readonly tone: DiagramTone;
    }
  | { readonly kind: 'polygon'; readonly points: string; readonly tone: DiagramTone }
  | { readonly kind: 'path'; readonly d: string; readonly tone: DiagramTone }
  | DiagramText;

/** Centred on `x`; with `start`, the line begins at `x` and runs in that direction. */
export interface DiagramText {
  readonly kind: 'text';
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly start?: 'ltr' | 'rtl';
}

export interface DiagramPicture {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly shapes: readonly DiagramShape[];
}

/** One connection in words, for people who do not see the picture. */
export interface DiagramConnection {
  readonly from: string;
  readonly to: string;
  readonly label: string;
}

export interface RenderedDiagram {
  readonly kind: 'flowchart' | 'sequence';
  readonly picture: DiagramPicture;
  /** Every node or participant, in the order it was written. */
  readonly names: readonly string[];
  readonly connections: readonly DiagramConnection[];
  /** Notes and frames of a sequence diagram; empty for a flowchart. */
  readonly remarks: readonly string[];
}

export interface DiagramPoint {
  readonly x: number;
  readonly y: number;
}

export interface DiagramSize {
  readonly width: number;
  readonly height: number;
}
