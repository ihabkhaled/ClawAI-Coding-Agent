import { labelShapes, num, withArrowhead } from '../diagram-drawing';
import { DIAGRAM_LINE_HEIGHT } from '../diagram.constants';

import { xmlText } from './diagram-escape';
import { layoutGraph } from './diagram-layout';

import type { DiagramPoint, DiagramShape } from '../diagram.types';
import type { LayoutBox, PlacedEdge, PlacedGroup, PlacedNode } from './diagram-layout.types';
import type { DiagramGraph, GraphLine } from './diagram-model.types';

const INK = '#1f2937';
const NODE = `fill="#f8fafc" stroke="${INK}"`;
const LINES: Readonly<Record<GraphLine, string>> = {
  dashed: ' stroke-dasharray="5 4"',
  solid: '',
  thick: ' stroke-width="3"',
};

function rect(box: LayoutBox, attributes: string): string {
  return `<rect x="${num(box.x)}" y="${num(box.y)}" width="${num(box.width)}" height="${num(box.height)}" ${attributes}/>`;
}

function polygon(points: readonly (readonly [number, number])[], attributes: string): string {
  const list = points.map(([x, y]) => `${num(x)},${num(y)}`).join(' ');
  return `<polygon points="${list}" ${attributes}/>`;
}

function cylinder({ x, y, width, height }: LayoutBox): string {
  const rx = num(width / 2);
  const left = num(x);
  const right = num(x + width);
  const top = num(y + 8);
  const bottom = num(y + height - 8);
  const lid = `A${rx} 8 0 0 0`;
  return (
    `<path d="M${left} ${top} L${left} ${bottom} ${lid} ${right} ${bottom} L${right} ${top} ` +
    `A${rx} 8 0 0 0 ${left} ${top} ${lid} ${right} ${top}" ${NODE}/>`
  );
}

function outline({ node, box }: PlacedNode): string {
  const { x, y, width, height } = box;
  const middle = y + height / 2;
  switch (node.shape) {
    case 'cylinder':
      return cylinder(box);
    case 'diamond':
      return polygon(
        [
          [x + width / 2, y],
          [x + width, middle],
          [x + width / 2, y + height],
          [x, middle],
        ],
        NODE,
      );
    case 'ellipse':
      return `<ellipse cx="${num(x + width / 2)}" cy="${num(middle)}" rx="${num(width / 2)}" ry="${num(height / 2)}" ${NODE}/>`;
    case 'hexagon':
      return polygon(
        [
          [x + 14, y],
          [x + width - 14, y],
          [x + width, middle],
          [x + width - 14, y + height],
          [x + 14, y + height],
          [x, middle],
        ],
        NODE,
      );
    case 'rectangle':
      return rect(box, NODE);
    case 'rounded':
      return rect(box, `rx="10" ${NODE}`);
  }
}

/** A white edge under each letter keeps a label readable where a line runs behind it. */
function text(lines: readonly string[], center: DiagramPoint, attributes = ''): string {
  return labelShapes(lines, center)
    .flatMap((shape) =>
      shape.kind === 'text'
        ? [
            `<text x="${num(shape.x)}" y="${num(shape.y)}"${attributes}>${xmlText(shape.text)}</text>`,
          ]
        : [],
    )
    .join('');
}

function headMarkup(head: DiagramShape | null): string {
  return head?.kind === 'polygon' ? `<polygon points="${head.points}" fill="${INK}"/>` : '';
}

function edgeMarkup({ edge, points, labelAt, lines }: PlacedEdge): string {
  const end = edge.arrow === 'none' ? { head: null, line: points } : withArrowhead(points);
  const start =
    edge.arrow === 'both' ? withArrowhead([...end.line].reverse()) : { head: null, line: end.line };
  const path = start.line
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${num(point.x)} ${num(point.y)}`)
    .join(' ');
  return (
    `<path d="${path}" fill="none" stroke="${INK}"${LINES[edge.line]}/>` +
    headMarkup(end.head) +
    headMarkup(start.head) +
    text(lines, labelAt, ' stroke="#ffffff" stroke-width="4" paint-order="stroke"')
  );
}

function groupMarkup({ box, lines }: PlacedGroup): string {
  const center = {
    x: box.x + box.width / 2,
    y: box.y + 6 + (lines.length * DIAGRAM_LINE_HEIGHT) / 2,
  };
  return rect(box, 'fill="none" stroke="#64748b" stroke-dasharray="4 4"') + text(lines, center);
}

/** Shapes and text only: no script, style, link, image, font or reference to anything outside. */
export function writeSvg(graph: DiagramGraph): string {
  const layout = layoutGraph(graph);
  const width = num(layout.width);
  const height = num(layout.height);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" font-family="sans-serif" font-size="12" text-anchor="middle" dominant-baseline="central" fill="${INK}">`,
    `<title>${xmlText(graph.title)}</title>`,
    `<rect width="${width}" height="${height}" fill="#ffffff"/>`,
    ...layout.groups.map(groupMarkup),
    ...layout.edges.map(edgeMarkup),
    ...layout.nodes.map((placed) => {
      const { box, lines } = placed;
      const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      return outline(placed) + text(lines, center);
    }),
    '</svg>',
    '',
  ].join('\n');
}
