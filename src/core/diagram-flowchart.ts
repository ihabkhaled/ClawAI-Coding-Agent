import {
  boxShape,
  labelShapes,
  labelSize,
  lineShape,
  pictureBounds,
  polygonShape,
  round,
  withArrowhead,
} from './diagram-drawing';
import { parseFlowchart } from './diagram-flowchart-parser';
import { FLOW_LOOP_REACH, flowNodeSize, layFlowchartRows } from './diagram-flowchart-rows';

import type {
  Flowchart,
  FlowEdge,
  FlowNode,
  FlowRoute,
  FlowRow,
  FlowSlot,
} from './diagram-flowchart.types';
import type { DiagramPoint, DiagramShape, DiagramSize, RenderedDiagram } from './diagram.types';

/** A shorter step than this into a node would leave no room for the arrowhead. */
const SHORTEST_ENTRY = 14;
const PORT_GAP = 16;
/** A loop's label may reach this far past its node before it would touch the next row. */
const LOOP_LABEL_OVERHANG = 20;
/** Shapes with a straight side, where several edges can arrive next to each other. */
const FLAT_SHAPES: ReadonlySet<string> = new Set(['rect', 'round', 'subroutine']);

/** Draws a Mermaid flowchart, or returns `null` when it is outside the supported subset. */
export function renderFlowchart(source: string): RenderedDiagram | null {
  const chart = parseFlowchart(source);
  if (chart === null) return null;
  const layout = layFlowchartRows(chart);
  if (layout === null) return null;

  const place = (cross: number, main: number): DiagramPoint =>
    chart.direction === 'across' ? { x: main, y: cross } : { x: cross, y: main };
  const slots = layout.rows.flatMap((row) => row.slots);
  const nodeShapes = slots.flatMap((slot) => slotNodeShapes(slot, layout.rows, place));
  const loops = loopShapes(chart, slots, layout.rows, place);
  if (loops === null) return null;
  const edges = layout.routes.flatMap((route) => routeShapes(route, layout.rows, place));
  const labels = slots.flatMap((slot) => bendLabelShapes(slot, layout.rows, place));

  const low = place(Math.min(...slots.map((slot) => slot.center - slot.reserved / 2)), 0);
  const high = place(
    Math.max(...slots.map((slot) => slot.center + slot.reserved / 2)),
    layout.rows.at(-1)?.end ?? 0,
  );
  return {
    connections: chart.edges.map((edge) => ({
      from: nodeName(chart, edge.from),
      label: edge.lines.join(' '),
      to: nodeName(chart, edge.to),
    })),
    kind: 'flowchart',
    names: chart.nodes.map((node) => nodeName(chart, node.id)),
    picture: {
      ...pictureBounds(low.x, low.y, high.x, high.y),
      shapes: [...edges, ...loops, ...labels, ...nodeShapes],
    },
    remarks: [],
  };
}

type Place = (cross: number, main: number) => DiagramPoint;

function nodeName(chart: Flowchart, id: string): string {
  const label = chart.nodes.find((node) => node.id === id)?.lines.join(' ') ?? '';
  return label === '' ? id : label;
}

function rowMiddle(slot: FlowSlot, rows: readonly FlowRow[]): number {
  const row = rows[slot.rank];
  return row === undefined ? 0 : (row.start + row.end) / 2;
}

function slotNodeShapes(slot: FlowSlot, rows: readonly FlowRow[], place: Place): DiagramShape[] {
  if (slot.node === undefined) return [];
  const center = place(slot.center, rowMiddle(slot, rows));
  const size = flowNodeSize(slot.node.lines, slot.node.shape);
  // The lid of a cylinder takes the top, so its label sits a little lower.
  const textCenter = slot.node.shape === 'cylinder' ? { x: center.x, y: center.y + 5 } : center;
  return [...outline(slot.node, center, size), ...labelShapes(slot.lines, textCenter)];
}

function outline(node: FlowNode, center: DiagramPoint, size: DiagramSize): DiagramShape[] {
  const { x, y } = center;
  const halfWidth = size.width / 2;
  const halfHeight = size.height / 2;
  switch (node.shape) {
    case 'diamond':
      return [
        polygonShape(
          [
            { x, y: y - halfHeight },
            { x: x + halfWidth, y },
            { x, y: y + halfHeight },
            { x: x - halfWidth, y },
          ],
          'node',
        ),
      ];
    case 'hexagon': {
      const slant = halfHeight / 2;
      return [
        polygonShape(
          [
            { x: x - halfWidth + slant, y: y - halfHeight },
            { x: x + halfWidth - slant, y: y - halfHeight },
            { x: x + halfWidth, y },
            { x: x + halfWidth - slant, y: y + halfHeight },
            { x: x - halfWidth + slant, y: y + halfHeight },
            { x: x - halfWidth, y },
          ],
          'node',
        ),
      ];
    }
    case 'cylinder':
      return [cylinderShape(center, size)];
    case 'subroutine':
      return [
        boxShape(center, size, 'node'),
        boxShape(center, { height: size.height, width: size.width - 12 }, 'node'),
      ];
    case 'circle':
    case 'stadium':
      return [boxShape(center, size, 'node', halfHeight)];
    case 'round':
      return [boxShape(center, size, 'node', 8)];
    default:
      return [boxShape(center, size, 'node', 2)];
  }
}

function cylinderShape(center: DiagramPoint, size: DiagramSize): DiagramShape {
  const lid = 7;
  const left = String(round(center.x - size.width / 2));
  const right = String(round(center.x + size.width / 2));
  const top = String(round(center.y - size.height / 2 + lid));
  const bottom = String(round(center.y + size.height / 2 - lid));
  const arc = `A${String(round(size.width / 2))} ${String(lid)} 0 0`;
  return {
    d: [
      `M${left} ${top} ${arc} 1 ${right} ${top} V${bottom} ${arc} 1 ${left} ${bottom} Z`,
      `M${left} ${top} ${arc} 0 ${right} ${top}`,
    ].join(' '),
    kind: 'path',
    tone: 'node',
  };
}

/** Where an edge meets a node: edges on the same straight side are spread along it. */
function port(slot: FlowSlot, neighbour: FlowSlot | undefined, side: 'after' | 'before'): number {
  if (neighbour === undefined || !FLAT_SHAPES.has(slot.node?.shape ?? '')) return slot.center;
  const neighbours = [...slot[side]].sort((left, right) => left.center - right.center);
  const gap = Math.min(PORT_GAP, (slot.cross * 0.6) / neighbours.length);
  return slot.center + (neighbours.indexOf(neighbour) - (neighbours.length - 1) / 2) * gap;
}

function routeShapes(route: FlowRoute, rows: readonly FlowRow[], place: Place): DiagramShape[] {
  const points: DiagramPoint[] = [];
  const add = (cross: number, main: number): void => {
    const point = place(cross, main);
    const last = points.at(-1);
    if (last?.x !== point.x || last.y !== point.y) points.push(point);
  };
  const lastIndex = route.slots.length - 1;
  route.slots.forEach((slot, index) => {
    const row = rows[slot.rank];
    if (row === undefined) return;
    const middle = (row.start + row.end) / 2;
    if (index === 0) {
      const cross = port(slot, route.slots[1], 'after');
      const side = middle + slot.main / 2;
      add(cross, side);
      if (row.end - side >= SHORTEST_ENTRY) add(cross, row.end);
    } else if (index === lastIndex) {
      const cross = port(slot, route.slots[index - 1], 'before');
      const side = middle - slot.main / 2;
      if (side - row.start >= SHORTEST_ENTRY) add(cross, row.start);
      add(cross, side);
    } else {
      add(slot.center, row.start);
      add(slot.center, row.end);
    }
  });
  return edgeShapes(route.edge, route.reversed ? points.reverse() : points);
}

function edgeShapes(edge: FlowEdge, points: readonly DiagramPoint[]): DiagramShape[] {
  const end = edge.arrowAtEnd ? withArrowhead(points) : { head: null, line: points };
  const backwards = [...end.line].reverse();
  const start = edge.arrowAtStart ? withArrowhead(backwards) : { head: null, line: backwards };
  return [
    lineShape([...start.line].reverse(), edge.tone),
    ...[end.head, start.head].filter((head) => head !== null),
  ];
}

function bendLabelShapes(slot: FlowSlot, rows: readonly FlowRow[], place: Place): DiagramShape[] {
  if (slot.node !== undefined || slot.lines.length === 0) return [];
  const center = place(slot.center, rowMiddle(slot, rows));
  const size = labelSize(slot.lines);
  return [
    boxShape(center, { height: size.height, width: size.width + 6 }, 'label-box'),
    ...labelShapes(slot.lines, center),
  ];
}

/** An edge from a node to itself. Only a node with straight sides has a place to hang it. */
function loopShapes(
  chart: Flowchart,
  slots: readonly FlowSlot[],
  rows: readonly FlowRow[],
  place: Place,
): DiagramShape[] | null {
  const shapes: DiagramShape[] = [];
  for (const edge of chart.edges) {
    if (edge.from !== edge.to) continue;
    const slot = slots.find((candidate) => candidate.node?.id === edge.from);
    if (slot === undefined || !FLAT_SHAPES.has(slot.node?.shape ?? '')) return null;
    const size = labelSize(edge.lines);
    const [depth, length] =
      chart.direction === 'across' ? [size.height, size.width] : [size.width, size.height];
    if (length > slot.main + LOOP_LABEL_OVERHANG) return null;
    const side = slot.center + slot.cross / 2;
    const middle = rowMiddle(slot, rows);
    const reach = side + FLOW_LOOP_REACH;
    const spread = slot.main / 4;
    const corners = [
      place(side, middle - spread),
      place(reach, middle - spread),
      place(reach, middle + spread),
      place(side, middle + spread),
    ];
    shapes.push(...edgeShapes(edge, corners));
    shapes.push(...labelShapes(edge.lines, place(reach + 4 + depth / 2, middle)));
  }
  return shapes;
}
