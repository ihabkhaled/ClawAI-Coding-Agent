import type { DiagramPoint } from '../diagram.types';
import type { GraphEdge, GraphGroup, GraphNode } from './diagram-model.types';

export interface LayoutBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface PlacedNode {
  readonly node: GraphNode;
  readonly box: LayoutBox;
  readonly lines: readonly string[];
}

export interface PlacedGroup {
  readonly group: GraphGroup;
  readonly box: LayoutBox;
  readonly lines: readonly string[];
}

export interface PlacedEdge {
  readonly edge: GraphEdge;
  /** At least two points, from the border of one node to the border of the other. */
  readonly points: readonly DiagramPoint[];
  readonly labelAt: DiagramPoint;
  readonly lines: readonly string[];
}

/** Positions in pixels, all at or above zero. */
export interface DiagramLayout {
  readonly width: number;
  readonly height: number;
  readonly nodes: readonly PlacedNode[];
  readonly groups: readonly PlacedGroup[];
  readonly edges: readonly PlacedEdge[];
}

export interface LayerItem {
  readonly id: string;
  readonly width: number;
  readonly height: number;
}

export interface LayerLink {
  readonly from: string;
  readonly to: string;
}

export interface LayeredItems {
  /** The top left corner of each item. */
  readonly corners: ReadonlyMap<string, DiagramPoint>;
  readonly width: number;
  readonly height: number;
}
