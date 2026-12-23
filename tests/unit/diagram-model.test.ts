import { describe, expect, it } from 'vitest';

import { cleanLabel, parseGraph } from '../../src/core/diagrams/diagram-model';
import {
  GRAPH_MAX_EDGES,
  GRAPH_MAX_LABEL_CHARACTERS,
  GRAPH_MAX_NODES,
} from '../../src/core/diagrams/diagram-model.constants';

const nodes = (count: number) =>
  Array.from({ length: count }, (_value, index) => ({ id: `x${String(index)}` }));

describe('parseGraph', () => {
  it('replaces every caller id with its own and fills in the defaults', () => {
    const graph = parseGraph({
      nodes: [
        { id: 'a"; evil', group: 'g' },
        { id: 'b', label: 'B' },
      ],
      edges: [{ from: 'a"; evil', to: 'b' }],
      groups: [{ id: 'g', label: 'Group' }, { id: 'empty' }],
    });
    expect(graph).toEqual({
      title: 'Diagram',
      direction: 'down',
      nodes: [
        { id: 'n1', label: 'a"; evil', shape: 'rectangle', group: 'g1' },
        { id: 'n2', label: 'B', shape: 'rectangle' },
      ],
      edges: [{ from: 'n1', to: 'n2', label: '', line: 'solid', arrow: 'end' }],
      groups: [{ id: 'g1', label: 'Group' }],
    });
  });

  it.each([
    ['no nodes', { nodes: [] }],
    ['too many nodes', { nodes: nodes(GRAPH_MAX_NODES + 1) }],
    [
      'too many edges',
      {
        nodes: nodes(1),
        edges: Array.from({ length: GRAPH_MAX_EDGES + 1 }, () => ({ from: 'x0', to: 'x0' })),
      },
    ],
    [
      'a label over the cap',
      { nodes: [{ id: 'a', label: 'x'.repeat(GRAPH_MAX_LABEL_CHARACTERS + 1) }] },
    ],
    ['a repeated id', { nodes: [{ id: 'a' }, { id: 'a' }] }],
    ['an edge to nowhere', { nodes: nodes(1), edges: [{ from: 'x0', to: 'missing' }] }],
    ['an unknown group', { nodes: [{ id: 'a', group: 'missing' }] }],
    ['an unknown shape', { nodes: [{ id: 'a', shape: 'image' }] }],
    ['a field it does not know', { nodes: [{ id: 'a', link: 'https://a.test' }] }],
    ['no object', 'graph'],
  ])('refuses %s', (_name, input) => {
    expect(() => parseGraph(input)).toThrow(/^Invalid diagram: /u);
  });

  it('does not treat an id such as __proto__ as anything but text', () => {
    const graph = parseGraph({
      nodes: [{ id: '__proto__' }, { id: 'constructor' }],
      edges: [{ from: '__proto__', to: 'constructor' }],
    });
    expect(graph.edges[0]).toMatchObject({ from: 'n1', to: 'n2' });
  });
});

describe('cleanLabel', () => {
  it('drops controls and direction overrides, and keeps lines and joiners', () => {
    expect(cleanLabel('  a\u0000b\r\nc\u202Ed  \n\n e ')).toBe('a b\nc d\ne');
    expect(cleanLabel('می\u200Cشود')).toBe('می\u200Cشود');
  });
});
