import { describe, expect, it } from 'vitest';

import { layoutGraph } from '../../src/core/diagrams/diagram-layout';
import { parseGraph } from '../../src/core/diagrams/diagram-model';
import { GRAPH_MAX_EDGES, GRAPH_MAX_NODES } from '../../src/core/diagrams/diagram-model.constants';
import { fullGraph } from '../helpers/diagram-graph';

import type { LayoutBox } from '../../src/core/diagrams/diagram-layout.types';

function overlap(a: LayoutBox, b: LayoutBox): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

function inside(inner: LayoutBox, outer: LayoutBox): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

function overlaps(boxes: readonly LayoutBox[]): number {
  return boxes.flatMap((a, index) => boxes.slice(index + 1).filter((b) => overlap(a, b))).length;
}

describe('layoutGraph', () => {
  it.each(['down', 'right'] as const)('places every node apart, going %s', (direction) => {
    const layout = layoutGraph({ ...fullGraph, direction });
    const canvas = { x: 0, y: 0, width: layout.width, height: layout.height };
    expect(layout.nodes).toHaveLength(fullGraph.nodes.length);
    expect(overlaps(layout.nodes.map(({ box }) => box))).toBe(0);
    expect(layout.nodes.every(({ box }) => inside(box, canvas))).toBe(true);
  });

  it('keeps a group around its own nodes and off the others', () => {
    const layout = layoutGraph(fullGraph);
    const group = layout.groups[0];
    if (group === undefined) throw new Error('no group');
    for (const { node, box } of layout.nodes) {
      expect(inside(box, group.box)).toBe(node.group === group.group.id);
      expect(overlap(box, group.box)).toBe(node.group === group.group.id);
    }
  });

  it('gives every edge, a self-loop included, at least two finite points', () => {
    const layout = layoutGraph(fullGraph);
    expect(layout.edges).toHaveLength(fullGraph.edges.length);
    for (const { points } of layout.edges) {
      expect(points.length).toBeGreaterThanOrEqual(2);
      expect(points.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y))).toBe(true);
    }
  });

  it('puts a target below its source, or beside it', () => {
    const chain = { nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ from: 'a', to: 'b' }] };
    const [a, b] = layoutGraph(parseGraph(chain)).nodes;
    expect(b?.box.y).toBeGreaterThan(a?.box.y ?? Infinity);
    const [left, right] = layoutGraph(parseGraph({ ...chain, direction: 'right' })).nodes;
    expect(right?.box.x).toBeGreaterThan(left?.box.x ?? Infinity);
  });

  it('lays out the largest graph allowed', () => {
    const graph = parseGraph({
      nodes: Array.from({ length: GRAPH_MAX_NODES }, (_value, index) => ({ id: String(index) })),
      edges: Array.from({ length: GRAPH_MAX_EDGES }, (_value, index) => ({
        from: String(index % GRAPH_MAX_NODES),
        to: String((index * 7 + 1) % GRAPH_MAX_NODES),
      })),
    });
    expect(overlaps(layoutGraph(graph).nodes.map(({ box }) => box))).toBe(0);
  });
});
