import { parseGraph } from '../../src/core/diagrams/diagram-model';

import type { DiagramGraph } from '../../src/core/diagrams/diagram-model.types';

/** Every shape, line and arrow, a group, a cycle, a self-loop and two lines between one pair. */
export const fullGraph: DiagramGraph = parseGraph({
  title: 'Order flow',
  nodes: [
    { id: 'web', label: 'Web app', shape: 'rounded', group: 'front' },
    { id: 'api', label: 'API', group: 'front' },
    { id: 'ok', label: 'Paid?', shape: 'diamond' },
    { id: 'db', label: 'Orders', shape: 'cylinder' },
    { id: 'queue', label: 'Queue', shape: 'hexagon' },
    { id: 'end', label: 'Done', shape: 'ellipse' },
  ],
  edges: [
    { from: 'web', to: 'api', label: 'calls' },
    { from: 'api', to: 'web', line: 'dashed' },
    { from: 'api', to: 'ok', line: 'thick' },
    { from: 'ok', to: 'db', arrow: 'both' },
    { from: 'ok', to: 'queue', arrow: 'none' },
    { from: 'queue', to: 'end' },
    { from: 'end', to: 'web' },
    { from: 'queue', to: 'queue', label: 'retry' },
  ],
  groups: [{ id: 'front', label: 'Front end' }],
});

/** One hostile text as the title, a node, a group and an edge label. */
export function hostileGraph(text: string): DiagramGraph {
  return parseGraph({
    title: text,
    nodes: [
      { id: 'a', label: text, group: 'g' },
      { id: 'b', label: 'b' },
    ],
    edges: [{ from: 'a', to: 'b', label: text }],
    groups: [{ id: 'g', label: text }],
  });
}
