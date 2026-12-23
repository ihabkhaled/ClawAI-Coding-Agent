export type GraphShape = 'cylinder' | 'diamond' | 'ellipse' | 'hexagon' | 'rectangle' | 'rounded';
export type GraphLine = 'dashed' | 'solid' | 'thick';
export type GraphArrow = 'both' | 'end' | 'none';
export type GraphDirection = 'down' | 'right';

/** `id` is ours (`n1`, `n2`, ...), never the caller's, so it is safe in every format. */
export interface GraphNode {
  readonly id: string;
  /** Cleaned text; may hold line feeds. Still untrusted: every writer escapes it. */
  readonly label: string;
  readonly shape: GraphShape;
  /** A `GraphGroup.id`. */
  readonly group?: string;
}

export interface GraphEdge {
  readonly from: string;
  readonly to: string;
  /** Empty when the edge has none. */
  readonly label: string;
  readonly line: GraphLine;
  readonly arrow: GraphArrow;
}

/** `id` is ours (`g1`, ...). A group always holds at least one node; groups do not nest. */
export interface GraphGroup {
  readonly id: string;
  readonly label: string;
}

/** The one validated diagram every writer takes. Only `parseGraph` makes one. */
export interface DiagramGraph {
  readonly title: string;
  readonly direction: GraphDirection;
  readonly nodes: readonly GraphNode[];
  readonly edges: readonly GraphEdge[];
  readonly groups: readonly GraphGroup[];
}
