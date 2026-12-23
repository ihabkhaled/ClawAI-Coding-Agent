import { describe, expect, it } from 'vitest';

import { renderFlowchart } from '../../src/core/diagram-flowchart';
import { parseFlowchart } from '../../src/core/diagram-flowchart-parser';

import type { DiagramShape } from '../../src/core/diagram.types';

type Rect = Extract<DiagramShape, { kind: 'rect' }>;

function rects(source: string, tone: Rect['tone']): Rect[] {
  const shapes = renderFlowchart(source)?.picture.shapes ?? [];
  return shapes.filter((shape): shape is Rect => shape.kind === 'rect' && shape.tone === tone);
}

function overlaps(left: Rect, right: Rect): boolean {
  return (
    left.x < right.x + right.width &&
    right.x < left.x + left.width &&
    left.y < right.y + right.height &&
    right.y < left.y + left.height
  );
}

const LOGIN = `flowchart TD
  A[Start] --> B{Valid?}
  B -->|yes| C([Open])
  B -- no --> D[(Log)]
  D -.-> A
  C ==> E((End))`;

describe('parseFlowchart', () => {
  it('reads shapes, labels and link styles', () => {
    const chart = parseFlowchart(LOGIN);

    expect(chart?.direction).toBe('down');
    expect(chart?.nodes.map(({ id, lines, shape }) => [id, lines.join('|'), shape])).toEqual([
      ['A', 'Start', 'rect'],
      ['B', 'Valid?', 'diamond'],
      ['C', 'Open', 'stadium'],
      ['D', 'Log', 'cylinder'],
      ['E', 'End', 'circle'],
    ]);
    expect(chart?.edges.map(({ from, lines, to, tone }) => [from, to, lines.join(), tone])).toEqual(
      [
        ['A', 'B', '', 'edge'],
        ['B', 'C', 'yes', 'edge'],
        ['B', 'D', 'no', 'edge'],
        ['D', 'A', '', 'edge-dotted'],
        ['C', 'E', '', 'edge-thick'],
      ],
    );
  });

  it('reads chains, groups, quoted labels, line breaks, comments and semicolons', () => {
    const chart = parseFlowchart(
      'graph LR; A["a; (b)<br/>c"] --> B & C --> D; %% note\n%% a comment\nC --- D',
    );

    expect(chart).toBeNull();
    const clean = parseFlowchart(
      'graph LR; A["a; (b)<br/>c"] --> B & C --> D\n%% a comment\nC --- D',
    );
    expect(clean?.direction).toBe('across');
    expect(clean?.nodes[0]?.lines).toEqual(['a; (b)', 'c']);
    expect(clean?.edges.map(({ from, to }) => from + to)).toEqual(['AB', 'AC', 'BD', 'CD', 'CD']);
    expect(clean?.edges.at(-1)?.arrowAtEnd).toBe(false);
  });

  it('drops colours and click targets, and keeps every node and link', () => {
    const chart = parseFlowchart(
      'graph TD\nA:::hot --> B\nstyle A fill:#f00\nclick A "https://evil.example"\nclassDef hot fill:#f00',
    );

    expect(chart?.nodes.map(({ id }) => id)).toEqual(['A', 'B']);
    expect(chart?.edges).toHaveLength(1);
  });

  it.each([
    'graph TD',
    'graph RL\nA-->B',
    'pie title Pets\n"Dogs" : 3',
    'graph TD\nsubgraph one\nA-->B\nend',
    'graph TD\nA-->',
    'graph TD\nA[open --> B',
    'graph TD\nA --o B',
    'graph TD\nA[/slanted/] --> B',
    '%%{init: {"theme":"dark"}}%%\ngraph TD\nA-->B',
    `graph TD\nA[${'x'.repeat(600)}]`,
    `graph TD\n${Array.from({ length: 61 }, (_, index) => `n${String(index)}`).join('\n')}`,
    `graph TD\n${'A-->B\n'.repeat(121)}`,
    `graph TD\n${'%% padding\n'.repeat(1_000)}A-->B`,
  ])('refuses what it does not draw: %#', (source) => {
    expect(parseFlowchart(source)).toBeNull();
    expect(renderFlowchart(source)).toBeNull();
  });
});

describe('renderFlowchart', () => {
  it('describes the chart in words', () => {
    const diagram = renderFlowchart(LOGIN);

    expect(diagram?.kind).toBe('flowchart');
    expect(diagram?.names).toEqual(['Start', 'Valid?', 'Open', 'Log', 'End']);
    expect(diagram?.connections[1]).toEqual({ from: 'Valid?', label: 'yes', to: 'Open' });
  });

  it('puts later steps lower for TD and further along for LR', () => {
    const [first, second] = rects('graph TD\nA-->B', 'node');
    const [left, right] = rects('graph LR\nA-->B', 'node');

    expect(second?.y).toBeGreaterThan((first?.y ?? 0) + (first?.height ?? 0));
    expect(right?.x).toBeGreaterThan((left?.x ?? 0) + (left?.width ?? 0));
  });

  it.each(['TD', 'LR'])('never lets two boxes or labels overlap (%s)', (direction) => {
    const source = [
      `graph ${direction}`,
      'A[One] -->|first label| B[Two]',
      'A -->|second label| B',
      'B -->|back again| A',
      'A --> C[A much longer label that has to wrap over lines]',
      'A --> D[Four]',
      'C --> E[Five]',
      'B --> E',
      'A -->|skips a row| F[Six]',
      'E --> F',
      'F -->|retry| F',
      'G[Alone]',
    ].join('\n');
    const boxes = [...rects(source, 'node'), ...rects(source, 'label-box')];

    expect(boxes).toHaveLength(11);
    boxes.forEach((box, index) => {
      for (const other of boxes.slice(index + 1)) expect(overlaps(box, other)).toBe(false);
    });
  });

  it('keeps every box inside the picture', () => {
    const picture = renderFlowchart(LOGIN)?.picture;
    if (picture === undefined) throw new Error('not drawn');

    for (const shape of picture.shapes) {
      if (shape.kind !== 'rect') continue;
      expect(shape.x).toBeGreaterThanOrEqual(picture.x);
      expect(shape.y).toBeGreaterThanOrEqual(picture.y);
      expect(shape.x + shape.width).toBeLessThanOrEqual(picture.x + picture.width);
      expect(shape.y + shape.height).toBeLessThanOrEqual(picture.y + picture.height);
    }
  });

  it('draws one arrowhead per arrow, at both ends for a two-way link', () => {
    const heads = (source: string): number =>
      (renderFlowchart(source)?.picture.shapes ?? []).filter(
        (shape) => shape.kind === 'polygon' && shape.tone === 'arrow',
      ).length;

    expect(heads('graph TD\nA-->B')).toBe(1);
    expect(heads('graph TD\nA<-->B')).toBe(2);
    expect(heads('graph TD\nA---B')).toBe(0);
  });

  it('carries markup in a label as text only', () => {
    const shapes = renderFlowchart('graph TD\nA["<img src=x onerror=y>"]')?.picture.shapes ?? [];

    expect(shapes.filter((shape) => shape.kind === 'text').map((shape) => shape.text)).toEqual([
      '<img src=x onerror=y>',
    ]);
  });

  it('finishes a dense chart at the limits quickly', () => {
    const edges = Array.from(
      { length: 120 },
      (_, index) => `n${String(index % 60)} --> n${String((index * 7 + 1) % 60)}`,
    );
    const started = performance.now();
    renderFlowchart(`graph TD\n${edges.join('\n')}`);

    expect(performance.now() - started).toBeLessThan(2_000);
  });
});
