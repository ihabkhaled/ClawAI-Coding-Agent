import { parseFlowchart } from '../diagram-flowchart-parser';
import { DIAGRAM_MAX_SOURCE_LENGTH } from '../diagram.constants';

import { parseGraph } from './diagram-model';

import type { FlowEdge, FlowNodeShape } from '../diagram-flowchart.types';
import type { DiagramGraph, GraphArrow, GraphDirection, GraphShape } from './diagram-model.types';

const HEADER = /^(?:graph|flowchart)(?:[ \t]+(TD|TB|BT|LR|RL))?$/u;
const SUBGRAPH = /^subgraph(?:[ \t]+(.+))?$/u;
const SUBGRAPH_WITH_TITLE = /^([\p{L}\p{N}_-]+)[ \t]*\[(.+)\]$/u;
const GROUP_END = 'end';
const GROUP_DIRECTION = /^direction[ \t]+(?:TD|TB|BT|LR|RL)$/u;
const QUOTED = /"([^"\n]*)"/gu;
/** A word the shared parser would wrap, which would put a space inside a path or a long name. */
const WORD = /[\p{L}\p{M}\p{N}_]+(?:[-./][\p{L}\p{M}\p{N}_]+)*/gu;
const LONG_WORD = 12;
const ENTITY = /#(\d{1,7}|quot|amp|lt|gt|apos|nbsp);/gu;
const NAMED: Readonly<Record<string, string>> = {
  amp: '&',
  apos: "'",
  gt: '>',
  lt: '<',
  nbsp: ' ',
  quot: '"',
};

const SHAPES: Readonly<Record<FlowNodeShape, GraphShape>> = {
  circle: 'ellipse',
  cylinder: 'cylinder',
  diamond: 'diamond',
  hexagon: 'hexagon',
  rect: 'rectangle',
  round: 'rounded',
  stadium: 'ellipse',
  subroutine: 'rectangle',
};

export const MERMAID_UNREADABLE =
  'This Mermaid diagram cannot be converted. Only flowcharts with the usual shapes, arrows and subgraphs can be read.';

interface Block {
  readonly id: string;
  readonly label: string;
  /** The statements written directly inside it. */
  readonly lines: string[];
}

/** Swaps text for short names the shared parser never wraps or cuts, and back. */
class Names {
  private readonly texts: string[] = [];
  private readonly known = new Map<string, string>();

  constructor(private readonly mark: string) {}

  hide(text: string): string {
    const found = this.known.get(text);
    if (found !== undefined) return found;
    const name = `${this.mark}${String(this.texts.length)}Z`;
    this.texts.push(text);
    this.known.set(text, name);
    return name;
  }

  show(text: string): string {
    const pattern = new RegExp(`${this.mark}(\\d+)Z`, 'gu');
    return text.replace(pattern, (name, index: string) => this.texts[Number(index)] ?? name);
  }
}

function freeMark(source: string): string {
  let mark = 'Zq';
  while (source.includes(mark)) mark += 'q';
  return mark;
}

function decoded(label: string): string {
  return label.replace(/<br ?\/?>/giu, '\n').replace(ENTITY, (entity, code: string) => {
    const named = NAMED[code];
    if (named !== undefined) return named;
    const point = Number(code);
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : entity;
  });
}

function arrowOf(edge: FlowEdge): GraphArrow {
  if (edge.arrowAtStart) return 'both';
  return edge.arrowAtEnd ? 'end' : 'none';
}

function blockOf(text: string, count: number): Block {
  const titled = SUBGRAPH_WITH_TITLE.exec(text);
  const id = titled?.[1] ?? (text || `group ${String(count + 1)}`);
  return { id, label: titled?.[2] ?? id, lines: [] };
}

/** Takes the subgraphs out: the statements that are left, and each subgraph's own. */
function splitGroups(lines: readonly string[]): { flat: string[]; blocks: Block[] } | null {
  const flat: string[] = [];
  const blocks: Block[] = [];
  const open: Block[] = [];
  for (const line of lines) {
    const start = SUBGRAPH.exec(line);
    if (start !== null) {
      const block = blockOf(start[1] ?? '', blocks.length);
      blocks.push(block);
      open.push(block);
    } else if (line === GROUP_END) {
      if (open.pop() === undefined) return null;
    } else if (!GROUP_DIRECTION.test(line)) {
      flat.push(line);
      open.at(-1)?.lines.push(line);
    }
  }
  return open.length === 0 ? { blocks, flat } : null;
}

/** The first subgraph that names a node holds it. Undefined when a subgraph cannot be read. */
function membership(blocks: readonly Block[]): ReadonlyMap<string, string> | undefined {
  const groupOf = new Map<string, string>();
  for (const block of blocks) {
    if (block.lines.every((line) => line.startsWith('%%'))) continue;
    const chart = parseFlowchart(['flowchart TD', ...block.lines].join('\n'));
    if (chart === null) return undefined;
    for (const { id } of chart.nodes) if (!groupOf.has(id)) groupOf.set(id, block.id);
  }
  return groupOf;
}

function directionOf(keyword: string | undefined): GraphDirection {
  return keyword === 'LR' || keyword === 'RL' ? 'right' : 'down';
}

/**
 * Reads a Mermaid flowchart through the parser the chat panel uses, plus subgraphs. Nested
 * subgraphs come out side by side. Throws for anything else rather than dropping a part of it.
 */
export function readMermaid(source: string, title?: string): DiagramGraph {
  if (source.length > DIAGRAM_MAX_SOURCE_LENGTH) throw new Error(MERMAID_UNREADABLE);
  const names = new Names(freeMark(source));
  const lines = source
    .replace(QUOTED, (_all, text: string) => `"${names.hide(text)}"`)
    .replace(WORD, (word) => (word.length < LONG_WORD ? word : names.hide(word)))
    .split(/\r?\n/u)
    .map((line) => line.trim().replace(/;$/u, '').trim())
    .filter((line) => line !== '');
  const start = lines.findIndex((line) => !line.startsWith('%%') || line.startsWith('%%{'));
  const header = HEADER.exec(lines[start] ?? '');
  const split = header === null ? null : splitGroups(lines.slice(start + 1));
  if (header === null || split === null) throw new Error(MERMAID_UNREADABLE);
  const chart = parseFlowchart(['flowchart TD', ...split.flat].join('\n'));
  const groupOf = membership(split.blocks);
  const groups = new Set(split.blocks.map((block) => block.id));
  // An arrow to a whole subgraph has no counterpart here, so it is refused and not misdrawn.
  if (chart === null || groupOf === undefined || chart.nodes.some(({ id }) => groups.has(id))) {
    throw new Error(MERMAID_UNREADABLE);
  }
  const text = (value: string): string => decoded(names.show(value.replace(/^"(.*)"$/u, '$1')));
  return parseGraph({
    ...(title === undefined ? {} : { title }),
    direction: directionOf(header[1]),
    nodes: chart.nodes.map((node) => {
      const group = groupOf.get(node.id);
      return {
        id: names.show(node.id),
        label: text(node.lines.join(' ')),
        shape: SHAPES[node.shape],
        ...(group === undefined ? {} : { group: names.show(group) }),
      };
    }),
    edges: chart.edges.map((edge) => ({
      from: names.show(edge.from),
      to: names.show(edge.to),
      label: text(edge.lines.join(' ')),
      line: edge.tone === 'edge' ? 'solid' : edge.tone === 'edge-thick' ? 'thick' : 'dashed',
      arrow: arrowOf(edge),
    })),
    groups: split.blocks.map((block) => ({
      id: names.show(block.id),
      label: text(block.label),
    })),
  });
}
