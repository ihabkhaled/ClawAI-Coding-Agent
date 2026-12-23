import { describe, expect, it } from 'vitest';

import { MERMAID_UNREADABLE, readMermaid } from '../../src/core/diagrams/diagram-mermaid-reader';
import { mermaidSources } from '../../src/core/diagrams/diagram-sources';
import { writeMermaid } from '../../src/core/diagrams/diagram-write-text';
import { fullGraph } from '../helpers/diagram-graph';

describe('readMermaid', () => {
  it('reads back what the writer wrote', () => {
    const graph = readMermaid(writeMermaid(fullGraph), fullGraph.title);
    expect({ ...graph, nodes: new Set(graph.nodes.map(({ label }) => label)) }).toMatchObject({
      title: 'Order flow',
      direction: 'down',
      nodes: new Set(fullGraph.nodes.map(({ label }) => label)),
      groups: [{ label: 'Front end' }],
    });
    expect(graph.edges.map(({ line, arrow }) => [line, arrow])).toEqual(
      fullGraph.edges.map(({ line, arrow }) => [line, arrow]),
    );
  });

  it('keeps a long name in one piece', () => {
    const path = 'src/services/features/diagram-export-feature-with-a-long-name.ts';
    const graph = readMermaid(`flowchart LR\n  a["${path}"] --> b`);
    expect(graph.direction).toBe('right');
    expect(graph.nodes[0]?.label).toBe(path);
  });

  it('decodes entity codes into plain text', () => {
    expect(readMermaid('flowchart TD\n  a["x #60;b#62; #quot;"]').nodes[0]?.label).toBe('x <b> "');
  });

  it.each([
    ['a sequence diagram', 'sequenceDiagram\n  A->>B: hi'],
    ['an open subgraph', 'flowchart TD\n  subgraph one\n  a --> b'],
    ['a stray end', 'flowchart TD\n  a --> b\n  end'],
    ['an arrow to a subgraph', 'flowchart TD\n  subgraph one\n  a\n  end\n  b --> one'],
    ['nothing', ''],
    ['a source over the cap', `flowchart TD\n${'  a --> b\n'.repeat(2_000)}`],
  ])('refuses %s instead of dropping a part', (_name, source) => {
    expect(() => readMermaid(source)).toThrow(MERMAID_UNREADABLE);
  });
});

describe('mermaidSources', () => {
  const flow = 'flowchart TD\n  a --> b';

  it('finds a whole file, each fenced block, and bare flowchart text', () => {
    expect(mermaidSources(flow, true)).toEqual([flow]);
    expect(mermaidSources(flow)).toEqual([flow]);
    const fenced = `Text\n\n\`\`\`mermaid\n${flow}\n\`\`\`\n\nMore\n\n\`\`\`mermaid\n${flow}\n\`\`\`\n`;
    expect(mermaidSources(fenced)).toHaveLength(2);
  });

  it('finds nothing in other text', () => {
    expect(mermaidSources('  ')).toEqual([]);
    expect(mermaidSources('const graph = 1;')).toEqual([]);
  });
});
