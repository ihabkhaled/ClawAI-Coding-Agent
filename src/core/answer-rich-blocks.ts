import { CHART_FENCE_LANGUAGE } from './answer-chart.constants';
import {
  ANSWER_INLINE_MATH_MAX_LENGTH,
  ANSWER_RICH_BLOCK_MAX_SOURCE_LENGTH,
  MATH_BLOCK_DELIMITER,
  MERMAID_FENCE_LANGUAGE,
} from './answer-rich-blocks.constants';

import type {
  AnswerBlockMatch,
  AnswerRichBlock,
  AnswerRichBlockKind,
  AnswerSegment,
  ParsedAnswerRichContent,
} from './answer-rich-blocks.types';

const OPENER_PATTERN = /`+|~{3,}|\$\$|\\\[|\\\(/gu;
/** A closing fence line, once trimmed: one that names a language is code, not a close. */
const ONLY_BACKTICKS_PATTERN = /^`+$/u;
const ONLY_TILDES_PATTERN = /^~+$/u;
const BRACKET_PATTERN = /\\[[\]]/gu;
const TEXT_COMMAND_PATTERN = /\\(?:text|textbf|textit|mathrm|mathbf|operatorname)\s*\{[^{}]*\}/gu;
const COMMAND_PATTERN = /\\[a-zA-Z]+/gu;
const TWO_WORDS_PATTERN = /[a-zA-Z]{3}[ \t]+[a-zA-Z]{2}/u;
/** One symbol, or a call such as `O(n)`: a formula although it holds no sign. */
const BARE_SYMBOL_PATTERN = /^[a-zA-Z](?:\([a-zA-Z, ]{1,40}\))?$/u;
const MATH_SIGN_PATTERN = /[\\^_=+\-*/<>\d]/u;

/**
 * Splits an answer into plain-text runs and rich blocks (fenced ```chart and ```mermaid blocks, `$$...$$` and
 * `\[...\]` formulas, `\(...\)` formulas in a sentence), in document order. Pure and offline.
 *
 * Other code (a fence of any language, or `inline code`) is skipped whole, so a shell script's `$$` is
 * never read as a formula. A block stays plain text when it is never closed, is empty, is longer than
 * {@link ANSWER_RICH_BLOCK_MAX_SOURCE_LENGTH}, or reads like a sentence rather than a formula.
 */
export function parseAnswerRichBlocks(markdown: string): ParsedAnswerRichContent {
  const segments: AnswerSegment[] = [];
  let richBlockCount = 0;
  let textStart = 0;
  let cursor = 0;

  for (;;) {
    OPENER_PATTERN.lastIndex = cursor;
    const opener = OPENER_PATTERN.exec(markdown);
    if (opener === null) break;
    const found = matchBlock(markdown, opener.index, opener[0]);
    cursor = found.end;
    if (found.block === undefined) continue;
    appendText(segments, markdown.slice(textStart, opener.index));
    segments.push(found.block);
    richBlockCount += 1;
    textStart = found.end;
  }
  appendText(segments, markdown.slice(textStart));
  return { richBlockCount, segments };
}

function matchBlock(markdown: string, index: number, opener: string): AnswerBlockMatch {
  const bodyStart = index + opener.length;
  if (opener.startsWith('~')) return { end: tildeFenceEnd(markdown, index, opener) };
  if (opener.startsWith('`')) {
    return opener.length >= 3
      ? matchFence(markdown, bodyStart, opener.length)
      : matchInlineCode(markdown, bodyStart, opener);
  }
  if (opener === MATH_BLOCK_DELIMITER) {
    return matchMath(markdown, bodyStart, MATH_BLOCK_DELIMITER, 'math-block');
  }
  if (opener === '\\[') return matchBracketMath(markdown, index, bodyStart);
  const window = markdown.slice(bodyStart, bodyStart + ANSWER_INLINE_MATH_MAX_LENGTH);
  const close = window.indexOf('\\)');
  const source = window.slice(0, Math.max(close, 0));
  return close >= 0 && !source.includes('\n') && looksLikeMath(source)
    ? {
        block: { kind: 'math-inline', source },
        end: bodyStart + close + 2,
      }
    : { end: bodyStart };
}

/** `\[` also appears in regular expressions, so a formula must stand on its own lines. */
function matchBracketMath(markdown: string, index: number, bodyStart: number): AnswerBlockMatch {
  let before = index - 1;
  while (markdown[before] === ' ' || markdown[before] === '\t') before -= 1;
  if (before >= 0 && markdown[before] !== '\n') return { end: bodyStart };
  BRACKET_PATTERN.lastIndex = bodyStart;
  const next = BRACKET_PATTERN.exec(markdown);
  // Stopping at the next opener too keeps a wall of openers cheap.
  if (next?.[0] !== '\\]') return { end: bodyStart };
  const rest = markdown.charAt(next.index + 2);
  const standsAlone = rest === '' || /[\s.,;]/u.test(rest);
  return standsAlone ? matchMath(markdown, bodyStart, '\\]', 'math-block') : { end: bodyStart };
}

function matchMath(
  markdown: string,
  bodyStart: number,
  closer: string,
  kind: AnswerRichBlockKind,
): AnswerBlockMatch {
  const close = markdown.indexOf(closer, bodyStart);
  if (close < 0) return { end: bodyStart };
  const source = markdown.slice(bodyStart, close);
  if (source.length > ANSWER_RICH_BLOCK_MAX_SOURCE_LENGTH) return { end: close + closer.length };
  return looksLikeMath(source)
    ? { block: { kind, source }, end: close + closer.length }
    : { end: bodyStart };
}

/** Two ordinary words in a row, a blank line, or no sign, digit or command at all: not a formula. */
function looksLikeMath(source: string): boolean {
  const trimmed = source.trim();
  if (trimmed === '' || /\n[ \t\r]*\n/u.test(trimmed)) return false;
  if (!MATH_SIGN_PATTERN.test(trimmed) && !BARE_SYMBOL_PATTERN.test(trimmed)) return false;
  const symbols = trimmed.replace(TEXT_COMMAND_PATTERN, ' ').replace(COMMAND_PATTERN, '');
  return !TWO_WORDS_PATTERN.test(symbols);
}

function matchInlineCode(markdown: string, bodyStart: number, opener: string): AnswerBlockMatch {
  const close = markdown.indexOf(opener, bodyStart);
  if (close < 0 || markdown.slice(bodyStart, close).includes('\n')) return { end: bodyStart };
  return { end: close + opener.length };
}

/** A fence that is never closed runs to the end of the answer, as it does in Markdown. */
function matchFence(markdown: string, bodyStart: number, length: number): AnswerBlockMatch {
  const infoEnd = markdown.indexOf('\n', bodyStart);
  const info = markdown.slice(bodyStart, infoEnd < 0 ? undefined : infoEnd);
  if (infoEnd < 0 || info.includes('`')) return { end: bodyStart };
  const fence = '`'.repeat(length);
  let lineBreak = infoEnd;
  while (lineBreak >= 0) {
    const nextBreak = markdown.indexOf('\n', lineBreak + 1);
    const line = markdown.slice(lineBreak + 1, nextBreak < 0 ? undefined : nextBreak);
    const close = line.trim();
    if (close.startsWith(fence) && ONLY_BACKTICKS_PATTERN.test(close)) {
      const end = lineBreak + 1 + line.trimEnd().length;
      const block = fencedBlock(
        info,
        markdown.slice(infoEnd + 1, Math.max(lineBreak, infoEnd + 1)),
      );
      return block === undefined ? { end } : { block, end };
    }
    lineBreak = nextBreak;
  }
  return { end: markdown.length };
}

/** A `~~~` fence is code too. It opens a line; elsewhere the tildes are ordinary text. */
function tildeFenceEnd(markdown: string, index: number, fence: string): number {
  let before = index - 1;
  while (markdown[before] === ' ' || markdown[before] === '\t') before -= 1;
  const bodyStart = index + fence.length;
  if (before >= 0 && markdown[before] !== '\n') return bodyStart;
  let lineBreak = markdown.indexOf('\n', bodyStart);
  while (lineBreak >= 0) {
    const nextBreak = markdown.indexOf('\n', lineBreak + 1);
    const line = markdown.slice(lineBreak + 1, nextBreak < 0 ? undefined : nextBreak).trim();
    if (line.startsWith(fence) && ONLY_TILDES_PATTERN.test(line)) {
      return nextBreak < 0 ? markdown.length : nextBreak;
    }
    lineBreak = nextBreak;
  }
  return markdown.length;
}

function fencedBlock(info: string, body: string): AnswerRichBlock | undefined {
  const source = body.replace(/\r$/u, '');
  const language = info.trim();
  const kind =
    language === MERMAID_FENCE_LANGUAGE
      ? 'mermaid'
      : language === CHART_FENCE_LANGUAGE
        ? 'chart'
        : undefined;
  return kind !== undefined &&
    source.trim() !== '' &&
    source.length <= ANSWER_RICH_BLOCK_MAX_SOURCE_LENGTH
    ? { kind, source }
    : undefined;
}

function appendText(segments: AnswerSegment[], text: string): void {
  if (text.length > 0) segments.push({ kind: 'text', text });
}
