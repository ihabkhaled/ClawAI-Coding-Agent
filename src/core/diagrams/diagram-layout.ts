import { labelSize, wrapLabel } from '../diagram-drawing';
import { DIAGRAM_LINE_HEIGHT } from '../diagram.constants';

import { layerItems } from './diagram-layers';
import {
  LAYOUT_GROUP_PADDING,
  LAYOUT_LOOP_REACH,
  LAYOUT_MARGIN,
  LAYOUT_NODE_MIN_HEIGHT,
  LAYOUT_NODE_MIN_WIDTH,
  LAYOUT_PARALLEL_GAP,
} from './diagram-layout.constants';

import type { DiagramPoint, DiagramSize } from '../diagram.types';
import type {
  DiagramLayout,
  LayerItem,
  LayerLink,
  LayoutBox,
  PlacedEdge,
  PlacedNode,
} from './diagram-layout.types';
import type { DiagramGraph, GraphEdge, GraphNode, GraphShape } from './diagram-model.types';

/** Room a shape needs around its text, as a factor and a fixed amount. */
const SHAPE_ROOM: Readonly<Record<GraphShape, readonly [factor: number, extra: number]>> = {
  cylinder: [1, 36],
  diamond: [1.7, 28],
  ellipse: [1.35, 24],
  hexagon: [1.1, 44],
  rectangle: [1, 28],
  rounded: [1, 28],
};

/** A group, or one node outside every group: what the outer layout moves around. */
interface Block extends LayerItem {
  readonly corners: ReadonlyMap<string, DiagramPoint>;
}

function linesOf(label: string): readonly string[] {
  return label === '' ? [] : label.split('\n').flatMap(wrapLabel);
}

function nodeSize(node: GraphNode): DiagramSize {
  const text = labelSize(linesOf(node.label));
  const [factor, extra] = SHAPE_ROOM[node.shape];
  return {
    width: Math.ceil(Math.max(LAYOUT_NODE_MIN_WIDTH, text.width * factor + extra)),
    height: Math.ceil(Math.max(LAYOUT_NODE_MIN_HEIGHT, text.height * factor + extra)),
  };
}

function groupHeaderHeight(label: string): number {
  return linesOf(label).length * DIAGRAM_LINE_HEIGHT + LAYOUT_GROUP_PADDING;
}

/** Lays each group out on its own, so one group's nodes can never land in another's box. */
function blocksOf(graph: DiagramGraph, items: ReadonlyMap<string, LayerItem>): readonly Block[] {
  const alone = graph.nodes.flatMap((node): Block[] => {
    const item = items.get(node.id);
    if (node.group !== undefined || item === undefined) return [];
    return [{ ...item, corners: new Map([[node.id, { x: 0, y: 0 }]]) }];
  });
  const grouped = graph.groups.map((group): Block => {
    const members = graph.nodes.flatMap((node) => {
      const item = node.group === group.id ? items.get(node.id) : undefined;
      return item === undefined ? [] : [item];
    });
    const inside = new Set(members.map((member) => member.id));
    const links = graph.edges.filter((edge) => inside.has(edge.from) && inside.has(edge.to));
    const placed = layerItems(members, links, graph.direction);
    const header = groupHeaderHeight(group.label);
    const width = Math.max(placed.width, labelSize(linesOf(group.label)).width);
    const left = LAYOUT_GROUP_PADDING + (width - placed.width) / 2;
    return {
      id: group.id,
      width: width + LAYOUT_GROUP_PADDING * 2,
      height: placed.height + header + LAYOUT_GROUP_PADDING,
      corners: new Map(
        [...placed.corners].map(([id, corner]) => [
          id,
          { x: corner.x + left, y: corner.y + header },
        ]),
      ),
    };
  });
  return [...grouped, ...alone];
}

function centerOf(box: LayoutBox): DiagramPoint {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Where a straight line from the middle of the shape towards `target` leaves the shape. */
function borderPoint(placed: PlacedNode, target: DiagramPoint): DiagramPoint {
  const center = centerOf(placed.box);
  const dx = target.x - center.x;
  const dy = target.y - center.y;
  const across = Math.abs(dx) / (placed.box.width / 2);
  const down = Math.abs(dy) / (placed.box.height / 2);
  const reach =
    placed.node.shape === 'ellipse'
      ? Math.hypot(across, down)
      : placed.node.shape === 'diamond'
        ? across + down
        : Math.max(across, down);
  if (reach === 0) return center;
  return { x: center.x + dx / reach, y: center.y + dy / reach };
}

function loopPoints(box: LayoutBox): readonly DiagramPoint[] {
  const right = box.x + box.width;
  const middle = box.y + box.height / 2;
  return [
    { x: right, y: middle - 9 },
    { x: right + LAYOUT_LOOP_REACH, y: middle - 9 },
    { x: right + LAYOUT_LOOP_REACH, y: middle + 9 },
    { x: right, y: middle + 9 },
  ];
}

function pairKey(edge: GraphEdge): string {
  return edge.from < edge.to ? `${edge.from} ${edge.to}` : `${edge.to} ${edge.from}`;
}

/** A line shifted sideways, so several edges between the same two nodes are all visible. */
function straightPoints(
  from: PlacedNode,
  to: PlacedNode,
  shift: number,
  forward: boolean,
): readonly DiagramPoint[] {
  const start = borderPoint(from, centerOf(to.box));
  const end = borderPoint(to, centerOf(from.box));
  const length = Math.hypot(end.x - start.x, end.y - start.y);
  if (length === 0 || shift === 0) return [start, end];
  // The same side for A to B and for B to A, or the two would shift onto each other.
  const side = (forward ? shift : -shift) / length;
  const move = { x: -(end.y - start.y) * side, y: (end.x - start.x) * side };
  return [start, end].map((point) => ({ x: point.x + move.x, y: point.y + move.y }));
}

function placedEdges(
  graph: DiagramGraph,
  nodes: ReadonlyMap<string, PlacedNode>,
): readonly PlacedEdge[] {
  const totals = new Map<string, number>();
  for (const edge of graph.edges) {
    totals.set(pairKey(edge), (totals.get(pairKey(edge)) ?? 0) + 1);
  }
  const seen = new Map<string, number>();
  return graph.edges.flatMap((edge): PlacedEdge[] => {
    const from = nodes.get(edge.from);
    const to = nodes.get(edge.to);
    if (from === undefined || to === undefined) return [];
    const key = pairKey(edge);
    const index = seen.get(key) ?? 0;
    seen.set(key, index + 1);
    const room = Math.min(from.box.width, from.box.height, to.box.width, to.box.height) / 2 - 6;
    const wanted = (index - ((totals.get(key) ?? 1) - 1) / 2) * LAYOUT_PARALLEL_GAP;
    const shift = Math.max(-room, Math.min(room, wanted));
    const points =
      edge.from === edge.to
        ? loopPoints(from.box)
        : straightPoints(from, to, shift, edge.from < edge.to);
    const start = points[Math.floor((points.length - 1) / 2)] ?? { x: 0, y: 0 };
    const end = points[Math.ceil(points.length / 2)] ?? start;
    return [
      {
        edge,
        points,
        labelAt: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 },
        lines: linesOf(edge.label),
      },
    ];
  });
}

/** A simple layered layout for the formats that store positions. Same graph, same picture. */
export function layoutGraph(graph: DiagramGraph): DiagramLayout {
  const items = new Map(graph.nodes.map((node) => [node.id, { id: node.id, ...nodeSize(node) }]));
  const blocks = blocksOf(graph, items);
  const blockOf = new Map(
    blocks.flatMap((block) => [...block.corners.keys()].map((id) => [id, block.id] as const)),
  );
  const links = graph.edges.map((edge): LayerLink => ({
    from: blockOf.get(edge.from) ?? edge.from,
    to: blockOf.get(edge.to) ?? edge.to,
  }));
  const outer = layerItems(blocks, links, graph.direction);
  const origins = new Map(
    [...outer.corners].map(([id, corner]) => [
      id,
      { x: corner.x + LAYOUT_MARGIN, y: corner.y + LAYOUT_MARGIN },
    ]),
  );
  const byId = new Map(blocks.map((block) => [block.id, block]));
  const nodes = graph.nodes.map((node): PlacedNode => {
    const block = byId.get(blockOf.get(node.id) ?? '');
    const origin = origins.get(block?.id ?? '') ?? { x: 0, y: 0 };
    const corner = block?.corners.get(node.id) ?? { x: 0, y: 0 };
    const { width, height } = items.get(node.id) ?? { width: 0, height: 0 };
    return {
      node,
      box: { x: origin.x + corner.x, y: origin.y + corner.y, width, height },
      lines: linesOf(node.label),
    };
  });
  return {
    // The extra reach keeps a self-loop on the outermost node inside the picture.
    width: outer.width + LAYOUT_MARGIN * 2 + LAYOUT_LOOP_REACH,
    height: outer.height + LAYOUT_MARGIN * 2,
    nodes,
    groups: graph.groups.map((group) => {
      const block = byId.get(group.id);
      const origin = origins.get(group.id) ?? { x: 0, y: 0 };
      return {
        group,
        box: { ...origin, width: block?.width ?? 0, height: block?.height ?? 0 },
        lines: linesOf(group.label),
      };
    }),
    edges: placedEdges(graph, new Map(nodes.map((placed) => [placed.node.id, placed]))),
  };
}
