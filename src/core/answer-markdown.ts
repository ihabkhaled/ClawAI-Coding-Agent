import { inlineParts } from './answer-inline';
import {
  ANSWER_QUOTE_MAX_DEPTH,
  BLOCK_PLACEHOLDER_PATTERN,
  FENCE_CLOSE_PATTERN,
  FENCE_PATTERN,
  HEADING_PATTERN,
  HELD_PATTERN,
  ITEM_FENCE_PATTERN,
  LIST_PATTERN,
  QUOTE_PATTERN,
  RULE_PATTERN,
  TABLE_PATTERN,
  TASK_PATTERN,
} from './answer-markdown.constants';
import { readTable } from './answer-table';

import type { ListMarker, PlacedParts, ReadBlock, ReadItem } from './answer-markdown.types';
import type { AnswerRichListItem, AnswerRichPart } from './answer-rich-view.types';

/**
 * The Markdown a chat answer normally uses (paragraphs, headings, lists, tasks, quotes, tables, rules,
 * fenced code, `inline code`, bold, italics, struck words and web links) as parts for the panel. Never markup: every word stays a
 * string. Anything else stays as written.
 */
export function markdownParts(
  text: string,
  placed: PlacedParts,
  written: readonly string[] = [],
  depth = 0,
): readonly AnswerRichPart[] {
  const lines = text.split(/\r?\n/u);
  const parts: AnswerRichPart[] = [];
  let paragraph: string[] = [];
  const flush = (): void => {
    if (paragraph.length > 0) {
      parts.push({ children: inlineParts(paragraph.join('\n'), placed), kind: 'paragraph' });
    }
    paragraph = [];
  };
  let index = 0;
  while (index < lines.length) {
    const line = lines[index] ?? '';
    const block = readBlock(lines, index, placed, depth);
    if (block !== undefined) {
      flush();
      parts.push(block.part);
      index = block.next;
      continue;
    }
    if (line.trim() === '') flush();
    else paragraph.push(line);
    index += 1;
  }
  flush();
  return parts.map((part) => asTyped(part, written));
}

/** Code and tables are shown as typed, so a formula held out of them goes back in. */
function asTyped(part: AnswerRichPart, written: readonly string[]): AnswerRichPart {
  if (part.kind === 'source') {
    const source = part.source.replace(
      HELD_PATTERN,
      (whole, held: string) => written[Number(held)] ?? whole,
    );
    return { kind: 'source', source };
  }
  if (part.kind === 'quote') {
    return { ...part, children: part.children.map((child) => asTyped(child, written)) };
  }
  if (part.kind !== 'list') return part;
  const items = part.items.map((item) => ({
    ...item,
    children: item.children.map((child) => asTyped(child, written)),
  }));
  return { ...part, items };
}

function readBlock(
  lines: readonly string[],
  index: number,
  placed: PlacedParts,
  depth: number,
): ReadBlock | undefined {
  const line = lines[index] ?? '';
  const alone = BLOCK_PLACEHOLDER_PATTERN.exec(line);
  const held = alone === null ? undefined : placed[Number(alone[1])];
  if (held !== undefined && !isInline(held)) return { next: index + 1, part: held };
  const fence = FENCE_PATTERN.exec(line)?.[1];
  if (fence !== undefined) return readFence(lines, index, fence);
  const heading = HEADING_PATTERN.exec(line);
  if (heading !== null) {
    const children = inlineParts(heading[2] ?? '', placed);
    return {
      next: index + 1,
      part: { children, kind: 'heading', level: (heading[1] ?? '').length },
    };
  }
  const marker = listMarker(line);
  return marker === undefined
    ? (readRuleOrQuote(lines, index, placed, depth) ?? readRows(lines, index, placed))
    : readList(lines, index, marker, placed);
}

function readRuleOrQuote(
  lines: readonly string[],
  index: number,
  placed: PlacedParts,
  depth: number,
): ReadBlock | undefined {
  const line = lines[index] ?? '';
  if (RULE_PATTERN.test(line)) return { next: index + 1, part: { kind: 'rule' } };
  const quoted = depth < ANSWER_QUOTE_MAX_DEPTH && QUOTE_PATTERN.test(line);
  return quoted ? readQuote(lines, index, placed, depth) : undefined;
}

/** The lines that carry the mark, read again without it; a line without one ends the quote. */
function readQuote(
  lines: readonly string[],
  index: number,
  placed: PlacedParts,
  depth: number,
): ReadBlock {
  let end = index + 1;
  while (end < lines.length && QUOTE_PATTERN.test(lines[end] ?? '')) end += 1;
  const inside = lines.slice(index, end).map((line) => line.replace(QUOTE_PATTERN, ''));
  const children = markdownParts(inside.join('\n'), placed, [], depth + 1);
  return { next: end, part: { children, kind: 'quote' } };
}

/** A table, or lines that open with a pipe without being one. */
function readRows(
  lines: readonly string[],
  index: number,
  placed: PlacedParts,
): ReadBlock | undefined {
  const table = readTable(lines, index, placed);
  if (table !== undefined) return table;
  return TABLE_PATTERN.test(lines[index] ?? '') ? readPipeLines(lines, index) : undefined;
}

function isInline(part: AnswerRichPart): boolean {
  return part.kind === 'text' || (part.kind === 'math' && !part.display);
}

/**
 * A fence that is never closed runs to the end of the answer, as it does in Markdown. `indent` is
 * how much leading space belongs to the list item around the fence, not to the code.
 */
function readFence(lines: readonly string[], index: number, fence: string, indent = 0): ReadBlock {
  let end = index + 1;
  while (end < lines.length && !closesFence(lines[end] ?? '', fence)) end += 1;
  const code = lines
    .slice(index + 1, end)
    .map((line) => line.slice(Math.min(indent, line.length - line.trimStart().length)));
  return { next: end + 1, part: { kind: 'source', source: code.join('\n') } };
}

/** Only fence characters and whitespace close, so an inner fence that names a language stays code. */
function closesFence(line: string, fence: string): boolean {
  const close = FENCE_CLOSE_PATTERN.exec(line)?.[1];
  // A fence is one character repeated, so a prefix match covers both the kind and the length.
  return close?.startsWith(fence) === true;
}

/** Lines that open with a pipe but are no table (no line of dashes under the first): as typed. */
function readPipeLines(lines: readonly string[], index: number): ReadBlock {
  let end = index + 1;
  while (end < lines.length && TABLE_PATTERN.test(lines[end] ?? '')) end += 1;
  return { next: end, part: { kind: 'source', source: lines.slice(index, end).join('\n') } };
}

function listMarker(line: string): ListMarker | undefined {
  const match = LIST_PATTERN.exec(line);
  if (match === null) return undefined;
  const [, indent = '', number, text = ''] = match;
  return {
    nested: indent.length >= 2,
    ordered: number !== undefined,
    start: Number(number ?? 1),
    text,
  };
}

/** Indented text carries on an item; a blank line stays inside the list only before another item. */
function belongsToList(lines: readonly string[], index: number, ordered: boolean): boolean {
  const line = lines[index] ?? '';
  const marker = listMarker(line);
  if (marker !== undefined) return marker.nested || marker.ordered === ordered;
  if (line.trim() === '') return listMarker(lines[index + 1] ?? '') !== undefined;
  return /^[ \t]+\S/u.test(line);
}

/** A fence inside an item is taken whole: its blank and unindented lines are code. */
function afterItemLine(lines: readonly string[], index: number): number {
  const line = lines[index] ?? '';
  const fence = ITEM_FENCE_PATTERN.exec(listMarker(line)?.text ?? line)?.[1];
  return fence === undefined ? index + 1 : readFence(lines, index, fence).next;
}

function listEnd(lines: readonly string[], index: number, ordered: boolean): number {
  let end = afterItemLine(lines, index);
  while (end < lines.length && belongsToList(lines, end, ordered)) {
    end = afterItemLine(lines, end);
  }
  return end;
}

/** The words after the box that opens a task, and whether it is ticked. */
function readTask(text: string): {
  readonly opening: string;
  readonly state: Pick<AnswerRichListItem, 'task'>;
} {
  const box = TASK_PATTERN.exec(text);
  if (box === null) return { opening: text, state: {} };
  return {
    opening: text.slice(box[0].length),
    state: { task: box[1] === ' ' ? 'open' : 'done' },
  };
}

/** One item: its text, and any fenced code in it kept as code with its own indentation. */
function readItem(
  lines: readonly string[],
  index: number,
  end: number,
  first: ListMarker,
  placed: PlacedParts,
): ReadItem {
  const children: AnswerRichPart[] = [];
  const { opening, state } = readTask(first.text);
  let text: string[] = [];
  const flush = (): void => {
    if (text.length > 0) children.push(...inlineParts(text.join('\n'), placed));
    text = [];
  };
  let at = index;
  while (at < end) {
    const line = lines[at] ?? '';
    const marker = listMarker(line);
    if (at > index && marker !== undefined) break;
    const table = at === index ? undefined : readTable(lines, at, placed, end);
    if (table !== undefined) {
      flush();
      children.push(table.part);
      at = table.next;
      continue;
    }
    const content = at === index ? opening : line.trim();
    const fence = ITEM_FENCE_PATTERN.exec(content)?.[1];
    if (fence === undefined) {
      if (content !== '') text.push(content);
      at += 1;
      continue;
    }
    flush();
    const column = line.length - (at === index ? opening : line.trimStart()).length;
    const block = readFence(lines, at, fence, column);
    children.push(block.part);
    at = block.next;
  }
  flush();
  return {
    item: { children, nested: first.nested, ...state },
    next: at,
  };
}

function readList(
  lines: readonly string[],
  index: number,
  first: ListMarker,
  placed: PlacedParts,
): ReadBlock {
  const end = listEnd(lines, index, first.ordered);
  const items: AnswerRichListItem[] = [];
  let children: AnswerRichListItem[] = [];
  let childMarker = first;
  // Nested items become a list of their own under the item above, with its own numbering.
  const nestChildren = (): void => {
    const parent = items.pop();
    if (parent === undefined) return;
    const list: AnswerRichPart = {
      items: children,
      kind: 'list',
      ordered: childMarker.ordered,
      start: childMarker.start,
    };
    items.push(
      children.length === 0 ? parent : { ...parent, children: [...parent.children, list] },
    );
    children = [];
  };
  let at = index;
  let marker: ListMarker | undefined = first;
  while (marker !== undefined && at < end) {
    const read = readItem(lines, at, end, marker, placed);
    if (marker.nested && items.length > 0) {
      if (children.length === 0) childMarker = marker;
      children.push({ ...read.item, nested: false });
    } else {
      nestChildren();
      items.push(read.item);
    }
    at = read.next;
    marker = listMarker(lines[at] ?? '');
  }
  nestChildren();
  return {
    next: end,
    part: { items, kind: 'list', ordered: first.ordered, start: first.start },
  };
}
