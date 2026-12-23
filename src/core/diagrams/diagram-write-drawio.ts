import { num } from '../diagram-drawing';

import { xmlText } from './diagram-escape';
import { layoutGraph } from './diagram-layout';

import type { LayoutBox, PlacedEdge } from './diagram-layout.types';
import type { DiagramGraph, GraphLine, GraphShape } from './diagram-model.types';

/** `html=0` everywhere: draw.io shows the label as plain text and never as markup. */
const TEXT = 'whiteSpace=wrap;html=0;';
const SHAPES: Readonly<Record<GraphShape, string>> = {
  cylinder: `shape=cylinder3;${TEXT}boundedLbl=1;backgroundOutline=1;size=10;`,
  diamond: `rhombus;${TEXT}perimeter=rhombusPerimeter;`,
  ellipse: `ellipse;${TEXT}perimeter=ellipsePerimeter;`,
  hexagon: `shape=hexagon;perimeter=hexagonPerimeter2;${TEXT}`,
  rectangle: TEXT,
  rounded: `rounded=1;${TEXT}`,
};
const LINES: Readonly<Record<GraphLine, string>> = {
  dashed: 'dashed=1;',
  solid: '',
  thick: 'strokeWidth=3;',
};
const GROUP = `${TEXT}dashed=1;fillColor=none;verticalAlign=top;container=1;collapsible=0;`;

function vertex(id: string, label: string, style: string, parent: string, box: LayoutBox): string {
  return (
    `        <mxCell id="${id}" value="${xmlText(label)}" style="${style}" vertex="1" parent="${parent}">` +
    `<mxGeometry x="${num(box.x)}" y="${num(box.y)}" width="${num(box.width)}" height="${num(box.height)}" as="geometry"/></mxCell>`
  );
}

function connector({ edge }: PlacedEdge, index: number): string {
  const ends =
    `startArrow=${edge.arrow === 'both' ? 'classic' : 'none'};` +
    `endArrow=${edge.arrow === 'none' ? 'none' : 'classic'};`;
  const style = `edgeStyle=orthogonalEdgeStyle;rounded=1;html=0;${ends}${LINES[edge.line]}`;
  return (
    `        <mxCell id="e${String(index + 1)}" value="${xmlText(edge.label)}" style="${style}" edge="1" parent="1" ` +
    `source="${edge.from}" target="${edge.to}"><mxGeometry relative="1" as="geometry"/></mxCell>`
  );
}

/** One uncompressed page. There is no `UserObject`, the only place draw.io keeps a link. */
export function writeDrawio(graph: DiagramGraph): string {
  const layout = layoutGraph(graph);
  const groups = new Map(layout.groups.map(({ group, box }) => [group.id, box]));
  return [
    '<mxfile>',
    `  <diagram id="page-1" name="${xmlText(graph.title)}">`,
    '    <mxGraphModel>',
    '      <root>',
    '        <mxCell id="0"/>',
    '        <mxCell id="1" parent="0"/>',
    ...layout.groups.map(({ group, box }) => vertex(group.id, group.label, GROUP, '1', box)),
    ...layout.nodes.map(({ node, box }) => {
      // A child's position counts from the corner of its container.
      const parent = groups.get(node.group ?? '');
      return vertex(node.id, node.label, SHAPES[node.shape], node.group ?? '1', {
        ...box,
        x: box.x - (parent?.x ?? 0),
        y: box.y - (parent?.y ?? 0),
      });
    }),
    ...layout.edges.map(connector),
    '      </root>',
    '    </mxGraphModel>',
    '  </diagram>',
    '</mxfile>',
    '',
  ].join('\n');
}
