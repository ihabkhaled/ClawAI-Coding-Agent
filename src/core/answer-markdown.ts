import {
  BLOCK_PLACEHOLDER_PATTERN,
  FENCE_CLOSE_PATTERN,
  FENCE_PATTERN,
  HEADING_PATTERN,
  HELD_PATTERN,
  INLINE_PATTERN,
  ITEM_FENCE_PATTERN,
  LIST_PATTERN,
  TABLE_PATTERN,
} from './answer-markdown.constants';

import type { ListMarker, PlacedParts, ReadBlock, ReadItem } from './answer-markdown.types';
import type { AnswerRichListItem, AnswerRichPart } from './answer-rich-view.types';

/**
 * The Markdown a chat answer normally uses (paragraphs, headings, lists, fenced code, tables kept as
 * code, `inline code` and bold) as parts for the panel. Never markup: every word stays a string.
 * Anything else, links included, stays as written.
 */
export function markdownParts(
  text: string,
  placed: PlacedParts,
  written: readonly string[] = [],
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
    const block = readBlock(lines, index, placed);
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
  if (TABLE_PATTERN.test(line)) return readTable(lines, index);
  const marker = listMarker(line);
  return marker === undefined ? undefined : readList(lines, index, marker, placed);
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

function readTable(lines: readonly string[], index: number): ReadBlock {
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

/** One item: its text, and any fenced code in it kept as code with its own indentation. */
function readItem(
  lines: readonly string[],
  index: number,
  end: number,
  first: ListMarker,
  placed: PlacedParts,
): ReadItem {
  const children: AnswerRichPart[] = [];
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
    const content = at === index ? first.text : line.trim();
    const fence = ITEM_FENCE_PATTERN.exec(content)?.[1];
    if (fence === undefined) {
      if (content !== '') text.push(content);
      at += 1;
      continue;
    }
    flush();
    const column = line.length - (at === index ? first.text : line.trimStart()).length;
    const block = readFence(lines, at, fence, column);
    children.push(block.part);
    at = block.next;
  }
  flush();
  return { item: { children, nested: first.nested }, next: at };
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

function inlineParts(text: string, placed: PlacedParts): readonly AnswerRichPart[] {
  const parts: AnswerRichPart[] = [];
  let from = 0;
  for (const match of text.matchAll(INLINE_PATTERN)) {
    const [whole, fenced, single, strong, held] = match;
    // A doubled span pads one space each side so that its own backticks can be written.
    const code = fenced?.replace(/^ ([\s\S]*) $/u, '$1') ?? single;
    if (match.index > from) parts.push({ kind: 'text', text: text.slice(from, match.index) });
    if (code !== undefined) parts.push({ kind: 'code', text: code });
    else if (strong !== undefined) {
      parts.push({ children: inlineParts(strong, placed), kind: 'strong' });
    } else parts.push(placed[Number(held)] ?? { kind: 'text', text: whole });
    from = match.index + whole.length;
  }
  if (from < text.length) parts.push({ kind: 'text', text: text.slice(from) });
  return parts;
}
