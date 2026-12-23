import {
  d2String,
  dotString,
  mermaidText,
  plantUmlText,
  structurizrString,
} from './diagram-escape';

import type {
  DiagramGraph,
  GraphArrow,
  GraphEdge,
  GraphLine,
  GraphNode,
  GraphShape,
} from './diagram-model.types';

const MERMAID_SHAPES: Readonly<Record<GraphShape, readonly [string, string]>> = {
  cylinder: ['[(', ')]'],
  diamond: ['{', '}'],
  ellipse: ['([', '])'],
  hexagon: ['{{', '}}'],
  rectangle: ['[', ']'],
  rounded: ['(', ')'],
};
const MERMAID_LINKS: Readonly<Record<GraphLine, Readonly<Record<GraphArrow, string>>>> = {
  dashed: { both: '<-.->', end: '-.->', none: '-.-' },
  solid: { both: '<-->', end: '-->', none: '---' },
  thick: { both: '<==>', end: '==>', none: '===' },
};

/** PlantUML's deployment diagram has no diamond, so a decision becomes a hexagon. */
const PLANTUML_KEYWORDS: Readonly<Record<GraphShape, string>> = {
  cylinder: 'database',
  diamond: 'hexagon',
  ellipse: 'usecase',
  hexagon: 'hexagon',
  rectangle: 'rectangle',
  rounded: 'card',
};
const PLANTUML_LINES: Readonly<Record<GraphLine, string>> = {
  dashed: '-[dashed]-',
  solid: '--',
  thick: '-[bold]-',
};

const DOT_SHAPES: Readonly<Record<GraphShape, string>> = {
  cylinder: 'shape=cylinder',
  diamond: 'shape=diamond',
  ellipse: 'shape=ellipse',
  hexagon: 'shape=hexagon',
  rectangle: 'shape=box',
  rounded: 'shape=box, style=rounded',
};
const DOT_LINES: Readonly<Record<GraphLine, string>> = {
  dashed: ', style=dashed',
  solid: '',
  thick: ', penwidth=3',
};
const DOT_ARROWS: Readonly<Record<GraphArrow, string>> = {
  both: ', dir=both',
  end: '',
  none: ', dir=none',
};

const D2_SHAPES: Readonly<Record<GraphShape, string>> = {
  cylinder: 'shape: cylinder',
  diamond: 'shape: diamond',
  ellipse: 'shape: oval',
  hexagon: 'shape: hexagon',
  rectangle: 'shape: rectangle',
  rounded: 'style.border-radius: 8',
};
const D2_LINES: Readonly<Record<GraphLine, string>> = {
  dashed: ' {style.stroke-dash: 4}',
  solid: '',
  thick: ' {style.stroke-width: 4}',
};
const D2_ARROWS: Readonly<Record<GraphArrow, string>> = { both: '<->', end: '->', none: '--' };

/** The nodes, each group's inside its own block, one line per node. */
function nested(
  graph: DiagramGraph,
  indent: string,
  open: (id: string, label: string) => string,
  close: string,
  line: (node: GraphNode) => string,
): readonly string[] {
  const members = (group: string | undefined): readonly GraphNode[] =>
    graph.nodes.filter((node) => node.group === group);
  return [
    ...graph.groups.flatMap((group) => [
      `${indent}${open(group.id, group.label)}`,
      ...members(group.id).map((node) => `${indent}  ${line(node)}`),
      `${indent}${close}`,
    ]),
    ...members(undefined).map((node) => `${indent}${line(node)}`),
  ];
}

function file(lines: readonly string[]): string {
  return `${lines.join('\n')}\n`;
}

export function writeMermaid(graph: DiagramGraph): string {
  const node = ({ id, label, shape }: GraphNode): string => {
    const [open, close] = MERMAID_SHAPES[shape];
    return `${id}${open}"${mermaidText(label)}"${close}`;
  };
  const edge = ({ from, to, label, line, arrow }: GraphEdge): string => {
    const text = label === '' ? '' : `|"${mermaidText(label)}"|`;
    return `  ${from} ${MERMAID_LINKS[line][arrow]}${text} ${to}`;
  };
  return file([
    `flowchart ${graph.direction === 'right' ? 'LR' : 'TD'}`,
    `  %% ${mermaidText(graph.title)}`,
    ...nested(graph, '  ', (id, label) => `subgraph ${id} ["${mermaidText(label)}"]`, 'end', node),
    ...graph.edges.map(edge),
  ]);
}

export function writePlantUml(graph: DiagramGraph): string {
  const edge = ({ from, to, label, line, arrow }: GraphEdge): string => {
    const link = `${arrow === 'both' ? '<' : ''}${PLANTUML_LINES[line]}${arrow === 'none' ? '' : '>'}`;
    return `${from} ${link} ${to}${label === '' ? '' : ` : ${plantUmlText(label)}`}`;
  };
  return file([
    '@startuml',
    `title ${plantUmlText(graph.title)}`,
    ...(graph.direction === 'right' ? ['left to right direction'] : []),
    ...nested(
      graph,
      '',
      (id, label) => `frame "${plantUmlText(label)}" as ${id} {`,
      '}',
      (node) => `${PLANTUML_KEYWORDS[node.shape]} "${plantUmlText(node.label)}" as ${node.id}`,
    ),
    ...graph.edges.map(edge),
    '@enduml',
  ]);
}

export function writeGraphviz(graph: DiagramGraph): string {
  const edge = ({ from, to, label, line, arrow }: GraphEdge): string =>
    `  ${from} -> ${to} [label=${dotString(label)}${DOT_LINES[line]}${DOT_ARROWS[arrow]}];`;
  return file([
    'digraph diagram {',
    `  graph [label=${dotString(graph.title)}, labelloc=t, rankdir=${graph.direction === 'right' ? 'LR' : 'TB'}];`,
    ...nested(
      graph,
      '  ',
      (id, label) => `subgraph cluster_${id} { label=${dotString(label)};`,
      '}',
      ({ id, label, shape }) => `${id} [label=${dotString(label)}, ${DOT_SHAPES[shape]}];`,
    ),
    ...graph.edges.map(edge),
    '}',
  ]);
}

export function writeD2(graph: DiagramGraph): string {
  const paths = new Map(
    graph.nodes.map(({ id, group }) => [id, group === undefined ? id : `${group}.${id}`]),
  );
  const edge = ({ from, to, label, line, arrow }: GraphEdge): string => {
    const text = label === '' && line === 'solid' ? '' : `: ${d2String(label)}${D2_LINES[line]}`;
    return `${paths.get(from) ?? from} ${D2_ARROWS[arrow]} ${paths.get(to) ?? to}${text}`;
  };
  return file([
    `# ${graph.title}`,
    `direction: ${graph.direction}`,
    ...nested(
      graph,
      '',
      (id, label) => `${id}: ${d2String(label)} {`,
      '}',
      ({ id, label, shape }) => `${id}: ${d2String(label)} {${D2_SHAPES[shape]}}`,
    ),
    ...graph.edges.map(edge),
  ]);
}

/** Structurizr refuses two elements with one name, so a repeated name gets a number. */
function uniqueNames(graph: DiagramGraph): ReadonlyMap<string, string> {
  const used = new Set<string>();
  const names = new Map<string, string>();
  for (const { id, label } of graph.nodes) {
    const name = structurizrString(label);
    let candidate = name;
    for (let copy = 2; used.has(candidate.toLowerCase()); copy += 1) {
      candidate = `${name.slice(0, -1)} (${String(copy)})"`;
    }
    used.add(candidate.toLowerCase());
    names.set(id, candidate);
  }
  return names;
}

/** Each relationship once: the language refuses a second one with the same ends and text. */
function relationships(edges: readonly GraphEdge[]): readonly string[] {
  const line = (from: string, to: string, label: string): string =>
    `    ${from} -> ${to}${label === '' ? '' : ` ${structurizrString(label)}`}`;
  return [
    ...new Set(
      edges.flatMap(({ from, to, label, arrow }) =>
        arrow === 'both' ? [line(from, to, label), line(to, from, label)] : [line(from, to, label)],
      ),
    ),
  ];
}

/** A system landscape: every node a software system. Shapes and line styles have no place in it. */
export function writeStructurizr(graph: DiagramGraph): string {
  const names = uniqueNames(graph);
  return file([
    `workspace ${structurizrString(graph.title)} {`,
    '  model {',
    ...nested(
      graph,
      '    ',
      (_id, label) => `group ${structurizrString(label)} {`,
      '}',
      ({ id }) => `${id} = softwareSystem ${names.get(id) ?? '"?"'}`,
    ),
    ...relationships(graph.edges),
    '  }',
    '  views {',
    '    systemLandscape "diagram" {',
    '      include *',
    `      autoLayout ${graph.direction === 'right' ? 'lr' : 'tb'}`,
    '    }',
    '  }',
    '}',
  ]);
}
