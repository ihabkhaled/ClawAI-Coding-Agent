import { ANSWER_RICH_BLOCK_MAX_SOURCE_LENGTH } from './answer-rich-blocks.constants';

import type {
  AnswerRichBlockKind,
  AnswerSegment,
  ParsedAnswerRichContent,
} from './answer-rich-blocks.types';

const MERMAID_FENCE_PATTERN = /```mermaid\r?\n([\s\S]*?)\r?\n```/g;
const MATH_BLOCK_PATTERN = /\$\$([\s\S]*?)\$\$/g;

interface RichBlockMatch {
  readonly kind: AnswerRichBlockKind;
  readonly match: RegExpExecArray;
}

/**
 * Splits an answer's markdown into plain-text runs and rich blocks (fenced ```mermaid diagrams and
 * `$$...$$` block math), in document order, with every character of the original preserved across the
 * returned segments. Pure and offline: it does no rendering and imports nothing from `vscode`.
 *
 * A block is left as plain text, rather than extracted, when its fence or delimiter is never closed, or
 * when its source is longer than {@link ANSWER_RICH_BLOCK_MAX_SOURCE_LENGTH} — a malformed or
 * pathological block never swallows or hides the rest of the answer.
 */
export function parseAnswerRichBlocks(markdown: string): ParsedAnswerRichContent {
  const segments: AnswerSegment[] = [];
  let richBlockCount = 0;
  let cursor = 0;

  while (cursor < markdown.length) {
    const next = findNextRichBlockMatch(markdown, cursor);
    if (!next) {
      appendText(segments, markdown.slice(cursor));
      break;
    }

    const { kind, match } = next;
    if (match.index > cursor) {
      appendText(segments, markdown.slice(cursor, match.index));
    }

    const source = match[1] ?? '';
    if (source.length <= ANSWER_RICH_BLOCK_MAX_SOURCE_LENGTH) {
      segments.push({ kind, source });
      richBlockCount += 1;
    } else {
      appendText(segments, match[0]);
    }
    cursor = match.index + match[0].length;
  }

  return { richBlockCount, segments };
}

function findNextRichBlockMatch(markdown: string, fromIndex: number): RichBlockMatch | null {
  MERMAID_FENCE_PATTERN.lastIndex = fromIndex;
  MATH_BLOCK_PATTERN.lastIndex = fromIndex;
  const mermaidMatch = MERMAID_FENCE_PATTERN.exec(markdown);
  const mathMatch = MATH_BLOCK_PATTERN.exec(markdown);

  if (mermaidMatch && mathMatch) {
    return mermaidMatch.index <= mathMatch.index
      ? { kind: 'mermaid', match: mermaidMatch }
      : { kind: 'math-block', match: mathMatch };
  }
  if (mermaidMatch) {
    return { kind: 'mermaid', match: mermaidMatch };
  }
  if (mathMatch) {
    return { kind: 'math-block', match: mathMatch };
  }
  return null;
}

function appendText(segments: AnswerSegment[], text: string): void {
  if (text.length === 0) {
    return;
  }
  const last = segments.at(-1);
  if (last?.kind === 'text') {
    segments[segments.length - 1] = { kind: 'text', text: last.text + text };
    return;
  }
  segments.push({ kind: 'text', text });
}
