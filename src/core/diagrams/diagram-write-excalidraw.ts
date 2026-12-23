import { labelSize } from '../diagram-drawing';

import { layoutGraph } from './diagram-layout';

import type { DiagramPoint } from '../diagram.types';
import type { LayoutBox, PlacedEdge, PlacedGroup, PlacedNode } from './diagram-layout.types';
import type { DiagramGraph, GraphLine, GraphShape } from './diagram-model.types';

type Element = Readonly<Record<string, unknown>>;

const FONT_SIZE = 12;
const LINE_HEIGHT = 1.25;
/** Excalidraw's own number for its plain sans-serif font. */
const FONT_FAMILY = 2;
const ADAPTIVE_RADIUS = 3;

/** Excalidraw draws rectangles, ellipses and diamonds; the other shapes become rectangles. */
const TYPES: Readonly<Record<GraphShape, string>> = {
  cylinder: 'rectangle',
  diamond: 'diamond',
  ellipse: 'ellipse',
  hexagon: 'rectangle',
  rectangle: 'rectangle',
  rounded: 'rectangle',
};
const STROKES: Readonly<Record<GraphLine, Element>> = {
  dashed: { strokeStyle: 'dashed' },
  solid: {},
  thick: { strokeWidth: 4 },
};

const rounded = (value: number): number => Math.round(value * 100) / 100;

/** The fields every element has. `link` is always null, so nothing on the canvas opens a page. */
function element(id: string, type: string, box: LayoutBox, more: Element): Element {
  return {
    id,
    type,
    x: rounded(box.x),
    y: rounded(box.y),
    width: rounded(box.width),
    height: rounded(box.height),
    angle: 0,
    strokeColor: '#1e1e1e',
    backgroundColor: 'transparent',
    fillStyle: 'solid',
    strokeWidth: 1,
    strokeStyle: 'solid',
    roughness: 1,
    opacity: 100,
    roundness: null,
    // Fixed instead of random, so the same diagram always gives the same file.
    seed: 1,
    version: 1,
    versionNonce: 1,
    index: null,
    isDeleted: false,
    groupIds: [],
    frameId: null,
    boundElements: null,
    updated: 1,
    created: null,
    link: null,
    locked: false,
    ...more,
  };
}

function textElement(
  id: string,
  label: string,
  lines: readonly string[],
  center: DiagramPoint,
  more: Element,
): Element {
  const width = labelSize(lines).width;
  const height = lines.length * FONT_SIZE * LINE_HEIGHT;
  const box = { x: center.x - width / 2, y: center.y - height / 2, width, height };
  return element(id, 'text', box, {
    text: lines.join('\n'),
    originalText: label,
    fontSize: FONT_SIZE,
    fontFamily: FONT_FAMILY,
    baseFontSize: null,
    textAlign: 'center',
    verticalAlign: 'middle',
    containerId: null,
    autoResize: true,
    lineHeight: LINE_HEIGHT,
    ...more,
  });
}

function centerOf(box: LayoutBox): DiagramPoint {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

function nodeElements(
  { node, box, lines }: PlacedNode,
  edges: readonly PlacedEdge[],
): readonly Element[] {
  const { id, label, shape } = node;
  const textId = `${id}-text`;
  const arrows = edges.flatMap(({ edge }, index) =>
    edge.from !== edge.to && (edge.from === id || edge.to === id)
      ? [{ id: `e${String(index + 1)}`, type: 'arrow' }]
      : [],
  );
  return [
    element(id, TYPES[shape], box, {
      roundness: shape === 'rounded' ? { type: ADAPTIVE_RADIUS } : null,
      boundElements: [{ id: textId, type: 'text' }, ...arrows],
    }),
    textElement(textId, label, lines, centerOf(box), { containerId: id }),
  ];
}

function binding(id: string, box: LayoutBox | undefined, at: DiagramPoint | undefined): unknown {
  if (box === undefined || at === undefined) return null;
  const ratio = (value: number): number => Math.round(Math.max(0, Math.min(1, value)) * 1e4) / 1e4;
  return {
    elementId: id,
    fixedPoint: [ratio((at.x - box.x) / box.width), ratio((at.y - box.y) / box.height)],
    mode: 'orbit',
  };
}

function edgeElements(
  { edge, points, labelAt, lines }: PlacedEdge,
  index: number,
  boxes: ReadonlyMap<string, LayoutBox>,
): readonly Element[] {
  const id = `e${String(index + 1)}`;
  const start = points[0] ?? { x: 0, y: 0 };
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const size = {
    ...start,
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys),
  };
  const loop = edge.from === edge.to;
  const labelled = lines.length > 0;
  const arrow = element(id, 'arrow', size, {
    ...STROKES[edge.line],
    points: points.map((point) => [rounded(point.x - start.x), rounded(point.y - start.y)]),
    startBinding: loop ? null : binding(edge.from, boxes.get(edge.from), start),
    endBinding: loop ? null : binding(edge.to, boxes.get(edge.to), points.at(-1)),
    startArrowhead: edge.arrow === 'both' ? 'arrow' : null,
    endArrowhead: edge.arrow === 'none' ? null : 'arrow',
    elbowed: false,
    boundElements: labelled ? [{ id: `${id}-text`, type: 'text' }] : null,
  });
  return labelled
    ? [arrow, textElement(`${id}-text`, edge.label, lines, labelAt, { containerId: id })]
    : [arrow];
}

function groupElements({ group, box, lines }: PlacedGroup): readonly Element[] {
  const groupIds = [`${group.id}-group`];
  const center = {
    x: box.x + box.width / 2,
    y: box.y + 6 + (lines.length * FONT_SIZE * LINE_HEIGHT) / 2,
  };
  return [
    element(group.id, 'rectangle', box, { strokeStyle: 'dashed', groupIds }),
    textElement(`${group.id}-text`, group.label, lines, center, { groupIds }),
  ];
}

/** JSON does the escaping: a label is only ever the value of `text` and `originalText`. */
export function writeExcalidraw(graph: DiagramGraph): string {
  const layout = layoutGraph(graph);
  const boxes = new Map(layout.nodes.map(({ node, box }) => [node.id, box]));
  const scene = {
    type: 'excalidraw',
    version: 2,
    source: 'ClawAI',
    elements: [
      ...layout.groups.flatMap(groupElements),
      ...layout.nodes.flatMap((placed) => nodeElements(placed, layout.edges)),
      ...layout.edges.flatMap((placed, index) => edgeElements(placed, index, boxes)),
    ],
    appState: { viewBackgroundColor: '#ffffff' },
    files: {},
  };
  return `${JSON.stringify(scene, undefined, 1)}\n`;
}
