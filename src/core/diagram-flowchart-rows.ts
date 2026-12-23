import { labelSize } from './diagram-drawing';
import { FLOWCHART_MAX_BENDS } from './diagram.constants';

import type {
  Flowchart,
  FlowEdge,
  FlowNode,
  FlowNodeShape,
  FlowRoute,
  FlowRow,
  FlowSlot,
} from './diagram-flowchart.types';
import type { DiagramSize } from './diagram.types';

const ORDER_SWEEPS = 6;
const ALIGN_SWEEPS = 10;
const SLOT_GAP = 22;
const ROW_GAP = 22;
export const FLOW_LOOP_REACH = 22;

/** The rows of the chart and the way every edge takes through them, or `null` past the size limit. */
export function layFlowchartRows(
  chart: Flowchart,
): { readonly rows: readonly FlowRow[]; readonly routes: readonly FlowRoute[] } | null {
  const loops = new Map<string, FlowEdge>();
  for (const edge of chart.edges) {
    if (edge.from !== edge.to) continue;
    if (loops.has(edge.from)) return null;
    loops.set(edge.from, edge);
  }
  const forward = chart.edges.filter((edge) => edge.from !== edge.to);
  const backward = backwardEdges(chart.nodes, forward);
  const ranks = nodeRanks(chart.nodes, forward, backward);
  const across = chart.direction === 'across';
  const slots = new Map(
    chart.nodes.map((node) => [
      node.id,
      nodeSlot(node, (ranks.get(node.id) ?? 0) * 2, across, loops.get(node.id)),
    ]),
  );
  const routes: FlowRoute[] = [];
  const bends: FlowSlot[] = [];
  for (const edge of forward) {
    const reversed = backward.has(edge);
    const first = slots.get(reversed ? edge.to : edge.from);
    const last = slots.get(reversed ? edge.from : edge.to);
    if (first === undefined || last === undefined) return null;
    const middle = bendSlots(edge, first.rank, last.rank, across);
    if (bends.length + middle.length > FLOWCHART_MAX_BENDS) return null;
    bends.push(...middle);
    const chain = [first, ...middle, last];
    chain.slice(1).forEach((slot, index) => {
      const previous = chain[index];
      if (previous === undefined) return;
      previous.after.push(slot);
      slot.before.push(previous);
    });
    routes.push({ edge, reversed, slots: chain });
  }
  const rows = groupByRank([...slots.values(), ...bends]);
  orderRows(rows);
  alignRows(rows);
  return { routes, rows: stackRows(rows) };
}

/** The edges that close a cycle, found by walking the chart from every node in turn. */
function backwardEdges(
  nodes: readonly FlowNode[],
  edges: readonly FlowEdge[],
): ReadonlySet<FlowEdge> {
  const leaving = new Map<string, FlowEdge[]>();
  for (const edge of edges) leaving.set(edge.from, [...(leaving.get(edge.from) ?? []), edge]);
  const state = new Map<string, 'done' | 'open'>();
  const backward = new Set<FlowEdge>();
  const visit = (id: string): void => {
    state.set(id, 'open');
    for (const edge of leaving.get(id) ?? []) {
      const target = state.get(edge.to);
      if (target === 'open') backward.add(edge);
      else if (target === undefined) visit(edge.to);
    }
    state.set(id, 'done');
  };
  for (const node of nodes) if (!state.has(node.id)) visit(node.id);
  return backward;
}

/** Longest path from a starting node, so every edge points to a later row. */
function nodeRanks(
  nodes: readonly FlowNode[],
  edges: readonly FlowEdge[],
  backward: ReadonlySet<FlowEdge>,
): ReadonlyMap<string, number> {
  const ranks = new Map(nodes.map((node) => [node.id, 0]));
  for (let changed = true, round = 0; changed && round <= nodes.length; round += 1) {
    changed = false;
    for (const edge of edges) {
      const [from, to] = backward.has(edge) ? [edge.to, edge.from] : [edge.from, edge.to];
      const lowest = (ranks.get(from) ?? 0) + 1;
      if ((ranks.get(to) ?? 0) >= lowest) continue;
      ranks.set(to, lowest);
      changed = true;
    }
  }
  return ranks;
}

export function flowNodeSize(lines: readonly string[], shape: FlowNodeShape): DiagramSize {
  const text = labelSize(lines);
  switch (shape) {
    case 'diamond':
      return { height: text.height / 0.4, width: Math.max(text.width / 0.6, 60) };
    case 'circle': {
      const side = Math.max(Math.hypot(text.width, text.height) + 12, 36);
      return { height: side, width: side };
    }
    case 'cylinder':
      return { height: text.height + 34, width: Math.max(text.width + 24, 60) };
    case 'hexagon':
    case 'stadium':
      return { height: text.height + 18, width: text.width + text.height + 28 };
    default:
      return { height: text.height + 18, width: Math.max(text.width + 24, 40) };
  }
}

function nodeSlot(
  node: FlowNode,
  rank: number,
  across: boolean,
  loop: FlowEdge | undefined,
): FlowSlot {
  const size = flowNodeSize(node.lines, node.shape);
  const cross = across ? size.height : size.width;
  const loopLabel = labelSize(loop?.lines ?? []);
  const loopRoom =
    loop === undefined ? 0 : FLOW_LOOP_REACH + 6 + (across ? loopLabel.height : loopLabel.width);
  return {
    after: [],
    before: [],
    center: 0,
    cross,
    lines: node.lines,
    main: across ? size.width : size.height,
    node,
    order: 0,
    rank,
    reserved: cross + loopRoom * 2,
  };
}

/** One bend per row the edge passes. The first one, always between two node rows, holds the label. */
function bendSlots(edge: FlowEdge, first: number, last: number, across: boolean): FlowSlot[] {
  return Array.from({ length: last - first - 1 }, (_, index) => {
    const lines = index === 0 ? edge.lines : [];
    const size = labelSize(lines);
    const room = lines.length === 0 ? 0 : 8;
    const cross = (across ? size.height : size.width) + room;
    return {
      after: [],
      before: [],
      center: 0,
      cross,
      lines,
      main: (across ? size.width : size.height) + room,
      order: 0,
      rank: first + 1 + index,
      reserved: cross,
    };
  });
}

function groupByRank(slots: readonly FlowSlot[]): FlowSlot[][] {
  const rows: FlowSlot[][] = [];
  for (const slot of slots) {
    const row = (rows[slot.rank] ??= []);
    slot.order = row.length;
    row.push(slot);
  }
  return Array.from(rows, (row: FlowSlot[] | undefined) => row ?? []);
}

function average(values: readonly number[], fallback: number): number {
  return values.length === 0
    ? fallback
    : values.reduce((total, value) => total + value, 0) / values.length;
}

/** Sorts each row by where its neighbours stand, down and up in turn, to untangle the edges. */
function orderRows(rows: readonly FlowSlot[][]): void {
  for (let sweep = 0; sweep < ORDER_SWEEPS; sweep += 1) {
    const down = sweep % 2 === 0;
    for (const row of down ? rows : [...rows].reverse()) {
      const wanted = new Map(
        row.map((slot) => [
          slot,
          average(
            (down ? slot.before : slot.after).map((neighbour) => neighbour.order),
            slot.order,
          ),
        ]),
      );
      row.sort((left, right) => (wanted.get(left) ?? 0) - (wanted.get(right) ?? 0));
      row.forEach((slot, index) => {
        slot.order = index;
      });
    }
  }
}

/** Pulls every slot towards its neighbours without letting two slots of a row touch. */
function alignRows(rows: readonly FlowSlot[][]): void {
  for (const row of rows) placeRow(row, () => 0);
  for (let sweep = 0; sweep < ALIGN_SWEEPS; sweep += 1) {
    const down = sweep % 2 === 0;
    for (const row of down ? rows : [...rows].reverse()) {
      placeRow(row, (slot) =>
        average(
          (down ? slot.before : slot.after).map((neighbour) => neighbour.center),
          slot.center,
        ),
      );
    }
  }
}

function placeRow(row: readonly FlowSlot[], wantedCenter: (slot: FlowSlot) => number): void {
  const wanted = row.map(wantedCenter);
  let edge = Number.NEGATIVE_INFINITY;
  row.forEach((slot, index) => {
    slot.center = Math.max(wanted[index] ?? 0, edge + slot.reserved / 2);
    edge = slot.center + slot.reserved / 2 + SLOT_GAP;
  });
  // Packing only ever pushes to one side; moving the row back by the average keeps it centred.
  const shift = average(
    row.map((slot, index) => (wanted[index] ?? 0) - slot.center),
    0,
  );
  for (const slot of row) slot.center += shift;
}

function stackRows(rows: readonly FlowSlot[][]): readonly FlowRow[] {
  let start = 0;
  return rows.map((slots) => {
    const end = start + Math.max(0, ...slots.map((slot) => slot.main));
    const row = { end, slots, start };
    start = end + ROW_GAP;
    return row;
  });
}
