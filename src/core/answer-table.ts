import { inlineParts } from './answer-inline';
import {
  ANSWER_TABLE_MAX_COLUMNS,
  ANSWER_TABLE_MAX_ROWS,
  FENCE_PATTERN,
  HEADING_PATTERN,
  LIST_PATTERN,
  TABLE_DELIMITER_CELL_PATTERN,
  TABLE_PATTERN,
} from './answer-markdown.constants';

import type { PlacedParts, ReadBlock, TableOpening } from './answer-markdown.types';
import type { AnswerColumnAlign, AnswerRichCell } from './answer-rich-view.types';

/**
 * A table as Markdown writes it: a header line, a line of dashes with as many cells, then rows until
 * a line without a pipe or the start of another block. `undefined` when the lines at `index` are no
 * table. `end` stops a table inside a list item at the end of the list.
 */
export function readTable(
  lines: readonly string[],
  index: number,
  placed: PlacedParts,
  end = lines.length,
): ReadBlock | undefined {
  const opening = readOpening(lines, index, end);
  if (opening === undefined) return undefined;
  const { align, header } = opening;
  let next = index + 2;
  while (next < end && isRow(lines[next] ?? '')) next += 1;
  if (align.length > ANSWER_TABLE_MAX_COLUMNS || next - index - 2 > ANSWER_TABLE_MAX_ROWS) {
    const source = lines.slice(index, next).join('\n');
    return { next, part: { kind: 'source', source } };
  }
  const cell = (text: string): AnswerRichCell => ({ children: inlineParts(text, placed) });
  const rows = lines.slice(index + 2, next).map((line) => fitted(line, align.length).map(cell));
  return { next, part: { align, head: header.map(cell), kind: 'table', rows } };
}

/** The header and its line of dashes, when the two lines at `index` are them. */
function readOpening(
  lines: readonly string[],
  index: number,
  end: number,
): TableOpening | undefined {
  const headerLine = lines[index] ?? '';
  if (index + 1 >= end || !headerLine.includes('|')) return undefined;
  const align = columnAligns(lines[index + 1] ?? '');
  if (align === undefined) return undefined;
  const header = cellTexts(headerLine);
  return header.length === align.length ? { align, header } : undefined;
}

/** The alignment of each column, or `undefined` when the line is not a table's line of dashes. */
function columnAligns(line: string): readonly AnswerColumnAlign[] | undefined {
  // A pipe is required, so a ruled line or an underlined heading is never taken for a table.
  if (!line.includes('|')) return undefined;
  const cells = cellTexts(line);
  if (!cells.every((cell) => TABLE_DELIMITER_CELL_PATTERN.test(cell))) return undefined;
  return cells.map((cell) => {
    if (!cell.endsWith(':')) return 'start';
    return cell.startsWith(':') ? 'center' : 'end';
  });
}

/** The cells of one line, split on every pipe that no backslash escapes. */
function cellTexts(line: string): string[] {
  const text = line.trim();
  const cells: string[] = [];
  let cell = '';
  for (let at = 0; at < text.length; at += 1) {
    const character = text.charAt(at);
    if (character === '\\' && text.charAt(at + 1) === '|') {
      cell += '|';
      at += 1;
    } else if (character === '|') {
      cells.push(cell.trim());
      cell = '';
    } else cell += character;
  }
  cells.push(cell.trim());
  // The pipes at either edge frame the row; they hold no cell.
  if (cells.length > 1 && text.startsWith('|')) cells.shift();
  if (cells.length > 1 && cells.at(-1) === '') cells.pop();
  return cells;
}

/** As many cells as the header: short rows are padded, and no word of a long row is dropped. */
function fitted(line: string, columns: number): string[] {
  const cells = cellTexts(line);
  if (cells.length > columns)
    cells.splice(columns - 1, cells.length, cells.slice(columns - 1).join(' | '));
  while (cells.length < columns) cells.push('');
  return cells;
}

function isRow(line: string): boolean {
  if (!line.includes('|')) return false;
  if (TABLE_PATTERN.test(line)) return true;
  return !HEADING_PATTERN.test(line) && !FENCE_PATTERN.test(line) && !LIST_PATTERN.test(line);
}
