import { hasRtlLetter, resolveTextDirection } from './text-direction';

import type { AnswerRichCell, AnswerRichListItem, AnswerRichPart } from './answer-rich-view.types';
import type { TextDirection } from './text-direction.types';

/**
 * Gives every block of a laid-out answer the direction of its own words, as the web app does: code,
 * formulas and pictures do not vote, and a block without letters inherits from the one around it.
 */
export function directedParts(parts: readonly AnswerRichPart[]): readonly AnswerRichPart[] {
  return parts.map(directed);
}

/** The direction of the whole answer, for the box that holds it. */
export function answerDirection(parts: readonly AnswerRichPart[]): TextDirection | undefined {
  return resolveTextDirection(joined(parts, false));
}

function directed(part: AnswerRichPart): AnswerRichPart {
  switch (part.kind) {
    case 'paragraph':
    case 'heading':
      return { ...part, ...own(prose(part, false)), children: directedParts(part.children) };
    case 'quote':
      return { ...part, ...own(prose(part, false)), children: directedParts(part.children) };
    case 'deleted':
    case 'emphasis':
    case 'strong':
      return { ...part, children: directedParts(part.children) };
    case 'link': {
      // An address or a Latin name stays left to right inside a right-to-left sentence.
      const words = joined(part.children, false);
      const direction = hasRtlLetter(words) ? resolveTextDirection(words) : 'ltr';
      return { ...part, ...(direction === undefined ? {} : { direction }) };
    }
    case 'list':
      return { ...part, ...own(prose(part, false)), items: part.items.map(directedItem) };
    case 'table':
      return {
        ...part,
        ...own(prose(part, false)),
        head: part.head.map(directedCell),
        rows: part.rows.map((row) => row.map(directedCell)),
      };
    default:
      return part;
  }
}

function directedItem(item: AnswerRichListItem): AnswerRichListItem {
  // A nested list speaks for itself, not for the item above it.
  const words = joined(item.children, true);
  return { ...item, ...own(words), children: directedParts(item.children) };
}

function directedCell(cell: AnswerRichCell): AnswerRichCell {
  return { ...own(joined(cell.children, false)), children: directedParts(cell.children) };
}

function own(words: string): { direction?: TextDirection } {
  const direction = resolveTextDirection(words);
  return direction === undefined ? {} : { direction };
}

function joined(parts: readonly AnswerRichPart[], skipLists: boolean): string {
  return parts.map((part) => prose(part, skipLists)).join('');
}

/** A part's own words. Spaces keep neighbouring blocks from gluing into one address. */
function prose(part: AnswerRichPart, skipLists: boolean): string {
  switch (part.kind) {
    case 'text':
      return part.text;
    case 'deleted':
    case 'emphasis':
    case 'strong':
    case 'link':
      return joined(part.children, skipLists);
    case 'paragraph':
    case 'heading':
    case 'quote':
      return ` ${joined(part.children, skipLists)} `;
    case 'list':
      if (skipLists) return ' ';
      return part.items.map((item) => ` ${joined(item.children, false)} `).join('');
    case 'table':
      return [part.head, ...part.rows]
        .flat()
        .map((cell) => ` ${joined(cell.children, false)} `)
        .join('');
    default:
      return ' ';
  }
}
