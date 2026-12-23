import { wrapLabel } from './diagram-drawing';
import {
  DIAGRAM_MAX_LABEL_LINES,
  DIAGRAM_MAX_SOURCE_LENGTH,
  DIAGRAM_MAX_STATEMENT_LENGTH,
  FLOWCHART_MAX_EDGES,
  FLOWCHART_MAX_NODES,
} from './diagram.constants';

import type {
  Flowchart,
  FlowEdge,
  FlowLink,
  FlowNode,
  FlowNodeShape,
} from './diagram-flowchart.types';

const HEADER_PATTERN = /^(?:graph|flowchart)[ \t]+(TD|TB|LR)$/u;
/** Colours and click targets. Leaving them out keeps the picture true, and keeps links out of it. */
const IGNORED_PATTERN = /^(?:classDef|class|style|linkStyle|click)[ \t]+(?![-=.&<~])/u;
const UNSUPPORTED_WORDS: ReadonlySet<string> = new Set(['subgraph', 'end', 'direction']);
const ID_PATTERN = /[\p{L}\p{N}_]+(?:-[\p{L}\p{N}_]+)*/uy;
const CLASS_SUFFIX_PATTERN = /:::[\w-]+/uy;
const PLAIN_LINK_PATTERN = /(<)?(-{2,}>|-{3,}|={2,}>|={3,}|-\.+->|-\.+-)/uy;
const PIPE_LABEL_PATTERN = /[ \t]*\|([^|]*)\|/uy;
const LABELLED_LINK_PATTERN = /(<)?(--(?![ox>-])|-\.|==)/uy;
const SPACE_PATTERN = /[ \t]*/uy;

/** Longest opener first, so `([` is not read as `(`. */
const SHAPES: readonly (readonly [string, string, FlowNodeShape])[] = [
  ['([', '])', 'stadium'],
  ['[(', ')]', 'cylinder'],
  ['[[', ']]', 'subroutine'],
  ['((', '))', 'circle'],
  ['{{', '}}', 'hexagon'],
  ['[', ']', 'rect'],
  ['(', ')', 'round'],
  ['{', '}', 'diamond'],
];

const LINK_CLOSERS: Readonly<Record<string, RegExp>> = {
  '--': /-{2,}>|-{3,}/gu,
  '-.': /\.+->|\.+-/gu,
  '==': /={2,}>|={3,}/gu,
};

/** Reads the supported subset of a Mermaid flowchart, or `null` when anything falls outside it. */
export function parseFlowchart(source: string): Flowchart | null {
  if (source.length > DIAGRAM_MAX_SOURCE_LENGTH) return null;
  const statements = flowchartStatements(source);
  const direction = HEADER_PATTERN.exec(statements?.[0] ?? '')?.[1];
  if (statements === null || direction === undefined) return null;

  const reader = new FlowchartReader();
  const complete = statements
    .slice(1)
    .every((statement) => IGNORED_PATTERN.test(statement) || reader.read(statement));
  return complete && reader.nodes.size > 0
    ? {
        direction: direction === 'LR' ? 'across' : 'down',
        edges: reader.edges,
        nodes: [...reader.nodes.values()],
      }
    : null;
}

/** One statement per line or `;`, but a `;` inside a label belongs to the label. */
function flowchartStatements(source: string): readonly string[] | null {
  const statements: string[] = [];
  for (const line of source.split(/\r?\n/u)) {
    const text = line.trim();
    if (text.startsWith('%%{')) return null;
    if (text === '' || text.startsWith('%%')) continue;
    if (text.length > DIAGRAM_MAX_STATEMENT_LENGTH) return null;
    statements.push(...splitStatements(text));
  }
  return statements;
}

function splitStatements(line: string): readonly string[] {
  const statements: string[] = [];
  let start = 0;
  let depth = 0;
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line.charAt(index);
    if (character === '"') quoted = !quoted;
    else if (quoted) continue;
    else if ('([{'.includes(character)) depth += 1;
    else if (')]}'.includes(character)) depth -= 1;
    else if (character === ';' && depth <= 0) {
      statements.push(line.slice(start, index).trim());
      start = index + 1;
    }
  }
  statements.push(line.slice(start).trim());
  return statements.filter((statement) => statement !== '');
}

class FlowchartReader {
  readonly nodes = new Map<string, FlowNode>();
  readonly edges: FlowEdge[] = [];
  private text = '';
  private position = 0;

  /** False when the statement is outside the subset or the chart has grown past its limits. */
  read(statement: string): boolean {
    this.text = statement;
    this.position = 0;
    let from = this.readGroup();
    while (from !== null && !this.atEnd()) {
      const link = this.readLink();
      const to = link === null ? null : this.readGroup();
      if (link === null || to === null) return false;
      for (const start of from) {
        for (const end of to) this.edges.push({ ...link, from: start, to: end });
      }
      from = to;
    }
    return (
      from !== null &&
      this.nodes.size <= FLOWCHART_MAX_NODES &&
      this.edges.length <= FLOWCHART_MAX_EDGES
    );
  }

  private atEnd(): boolean {
    this.match(SPACE_PATTERN);
    return this.position >= this.text.length;
  }

  private match(pattern: RegExp): RegExpExecArray | null {
    pattern.lastIndex = this.position;
    const match = pattern.exec(this.text);
    if (match !== null) this.position += match[0].length;
    return match;
  }

  /** `A`, or `A & B` for several nodes on one side of an arrow. */
  private readGroup(): readonly string[] | null {
    const ids: string[] = [];
    do {
      this.match(SPACE_PATTERN);
      const id = this.readNode();
      if (id === null) return null;
      ids.push(id);
      this.match(SPACE_PATTERN);
    } while (this.take('&'));
    return ids;
  }

  private take(token: string): boolean {
    if (!this.text.startsWith(token, this.position)) return false;
    this.position += token.length;
    return true;
  }

  private readNode(): string | null {
    const id = this.match(ID_PATTERN)?.[0];
    if (id === undefined || UNSUPPORTED_WORDS.has(id)) return null;
    const opened = SHAPES.find(([opener]) => this.take(opener));
    if (opened !== undefined) {
      const label = this.readLabel(opened[1]);
      const lines = label === null ? null : boundedLines(label);
      if (lines === null) return null;
      this.nodes.set(id, { id, lines, shape: opened[2] });
    } else if (!this.nodes.has(id)) {
      this.nodes.set(id, { id, lines: wrapLabel(id), shape: 'rect' });
    }
    this.match(CLASS_SUFFIX_PATTERN);
    return id;
  }

  private readLabel(closer: string): string | null {
    if (this.take('"')) {
      const end = this.text.indexOf('"', this.position);
      if (end < 0) return null;
      const label = this.text.slice(this.position, end);
      this.position = end + 1;
      return this.take(closer) ? label : null;
    }
    const end = this.text.indexOf(closer, this.position);
    if (end < 0) return null;
    const label = this.text.slice(this.position, end);
    this.position = end + closer.length;
    // A slash or backslash just inside the bracket is Mermaid's slanted box, which is not drawn here.
    return /["[\]{}]/u.test(label) || /^[/\\]|[/\\]$/u.test(label) ? null : label;
  }

  private readLink(): FlowLink | null {
    this.match(SPACE_PATTERN);
    const plain = this.match(PLAIN_LINK_PATTERN);
    if (plain !== null) {
      const label = this.match(PIPE_LABEL_PATTERN)?.[1] ?? '';
      return flowLink(plain[2] ?? '', label, plain[1] !== undefined);
    }
    const opened = this.match(LABELLED_LINK_PATTERN);
    const closer = LINK_CLOSERS[opened?.[2] ?? ''];
    if (opened === null || closer === undefined) return null;
    closer.lastIndex = this.position;
    const closed = closer.exec(this.text);
    if (closed === null) return null;
    const label = this.text.slice(this.position, closed.index);
    this.position = closed.index + closed[0].length;
    return flowLink(`${opened[2] ?? ''}${closed[0]}`, label, opened[1] !== undefined);
  }
}

function flowLink(arrow: string, rawLabel: string, arrowAtStart: boolean): FlowLink | null {
  const label = rawLabel.trim().replace(/^"([^"]*)"$/u, '$1');
  const lines = label === '' ? [] : boundedLines(label);
  if (lines === null) return null;
  const tone = arrow.includes('.') ? 'edge-dotted' : arrow.includes('=') ? 'edge-thick' : 'edge';
  return { arrowAtEnd: arrow.endsWith('>'), arrowAtStart, lines, tone };
}

function boundedLines(label: string): readonly string[] | null {
  const lines = wrapLabel(label);
  return lines.length <= DIAGRAM_MAX_LABEL_LINES ? lines : null;
}
