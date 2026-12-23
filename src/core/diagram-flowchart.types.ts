export type FlowNodeShape =
  'circle' | 'cylinder' | 'diamond' | 'hexagon' | 'rect' | 'round' | 'stadium' | 'subroutine';

export interface FlowNode {
  readonly id: string;
  readonly lines: readonly string[];
  readonly shape: FlowNodeShape;
}

export interface FlowEdge {
  readonly from: string;
  readonly to: string;
  readonly lines: readonly string[];
  readonly tone: 'edge' | 'edge-dotted' | 'edge-thick';
  readonly arrowAtStart: boolean;
  readonly arrowAtEnd: boolean;
}

export interface Flowchart {
  /** `down` for TD and TB, `across` for LR. */
  readonly direction: 'across' | 'down';
  readonly nodes: readonly FlowNode[];
  readonly edges: readonly FlowEdge[];
}

/** An edge as written, before it is joined to the nodes on both sides. */
export type FlowLink = Omit<FlowEdge, 'from' | 'to'>;

/**
 * One slot in a row of the layered layout: a node, or the bend of an edge that passes the row.
 * `cross` runs along the row and `main` from row to row, so one layout serves both directions.
 */
export interface FlowSlot {
  readonly rank: number;
  readonly cross: number;
  readonly main: number;
  /** Room kept free around the slot, which is wider than the slot for a node with a loop. */
  readonly reserved: number;
  readonly lines: readonly string[];
  readonly node?: FlowNode;
  readonly before: FlowSlot[];
  readonly after: FlowSlot[];
  center: number;
  order: number;
}

/** An edge with the slots it runs through, from the earlier row to the later one. */
export interface FlowRoute {
  readonly edge: FlowEdge;
  readonly slots: readonly FlowSlot[];
  /** The edge points back up, so its route is drawn from the last slot to the first. */
  readonly reversed: boolean;
}

export interface FlowRow {
  readonly slots: FlowSlot[];
  readonly start: number;
  readonly end: number;
}
