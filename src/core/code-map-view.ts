import {
  boxShape,
  labelShapes,
  labelSize,
  lineShape,
  round,
  withArrowhead,
} from './diagram-drawing';
import { layoutGraph } from './diagrams/diagram-layout';
import { parseGraph } from './diagrams/diagram-model';
import { writeMermaid } from './diagrams/diagram-write-text';

import type { CodeMap, CodeMapStep } from './code-map.types';
import type { CodePageBox, CodePagePicture } from './code-page.types';
import type { DiagramShape } from './diagram.types';
import type { PlacedEdge, PlacedNode } from './diagrams/diagram-layout.types';
import type { DiagramGraph } from './diagrams/diagram-model.types';

const LABEL_CHARACTERS = 300;

export function placeLabel({ path, line }: Pick<CodeMapStep, 'line' | 'path'>): string {
  return `${path}:${String(line)}`;
}

function boxLabel({ title, path, line }: CodeMapStep, index: number): string {
  const file = path.slice(path.lastIndexOf('/') + 1);
  return `${String(index + 1)}. ${title}\n${placeLabel({ path: file, line })}`;
}

export function codeMapGraph(map: CodeMap): DiagramGraph {
  return parseGraph({
    title: map.title,
    nodes: map.steps.map((step, index) => ({
      id: String(index),
      label: boxLabel(step, index).slice(0, LABEL_CHARACTERS),
      shape: 'rounded',
    })),
    edges: map.arrows.map(({ from, to, label }) => ({ from: String(from), to: String(to), label })),
  });
}

function edgeShapes({ points, labelAt, lines }: PlacedEdge): readonly DiagramShape[] {
  const { head, line } = withArrowhead(points);
  return [
    lineShape(line, 'edge'),
    ...(head === null ? [] : [head]),
    ...(lines.length === 0 ? [] : [boxShape(labelAt, labelSize(lines), 'label-box')]),
    ...labelShapes(lines, labelAt),
  ];
}

function nodeBox({ box, lines }: PlacedNode, index: number, step: CodeMapStep): CodePageBox {
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  return {
    index,
    name: `${String(index + 1)}. ${step.title}, ${placeLabel(step)}`,
    shapes: [boxShape(center, box, 'node', 10), ...labelShapes(lines, center)],
  };
}

/** Shapes for the page to draw. A box's `index` is its step's position, all a click sends back. */
export function codeMapPicture(map: CodeMap): CodePagePicture {
  const layout = layoutGraph(codeMapGraph(map));
  return {
    name: map.title,
    width: round(layout.width),
    height: round(layout.height),
    shapes: layout.edges.flatMap(edgeShapes),
    boxes: layout.nodes.flatMap((placed, index) => {
      const step = map.steps[index];
      return step === undefined ? [] : [nodeBox(placed, index, step)];
    }),
  };
}

/** Punctuation escaped, so model text cannot become a link, an image or markup. */
function markdownText(value: string): string {
  return value.replaceAll(/[!-/:-@[-`{-~]/gu, String.raw`\$&`);
}

function markdownLink(step: CodeMapStep): string {
  const target = step.path
    .split('/')
    .map((part) => encodeURIComponent(part).replaceAll('(', '%28').replaceAll(')', '%29'))
    .join('/');
  return `[${markdownText(placeLabel(step))}](${target}#L${String(step.line)})`;
}

/** The steps that follow one step, as `2, 3 (when signed out)`; empty for the last ones. */
export function nextSteps(map: CodeMap, index: number): string {
  return map.arrows
    .filter(({ from }) => from === index)
    .map(({ to, label }) => `${String(to + 1)}${label === '' ? '' : ` (${label})`}`)
    .join(', ');
}

/** The map as a list and a Mermaid diagram. Links are relative to the workspace folder. */
export function codeMapMarkdown(map: CodeMap, notes: readonly string[]): string {
  const steps = map.steps.map((step, index) => {
    const detail = step.detail === '' ? '' : `: ${markdownText(step.detail)}`;
    const next = nextSteps(map, index);
    const arrow = next === '' ? '' : ` → ${markdownText(next)}`;
    return `${String(index + 1)}. **${markdownText(step.title)}** ${markdownLink(step)}${detail}${arrow}`;
  });
  return [
    `# ${markdownText(map.title)}`,
    ...notes.map(markdownText),
    steps.join('\n'),
    `\`\`\`mermaid\n${writeMermaid(codeMapGraph(map)).trimEnd()}\n\`\`\`\n`,
  ].join('\n\n');
}
