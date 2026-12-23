import {
  BARE_CONTROL_END,
  BARE_CONTROL_HEADER,
  BLOCK_OPENER,
  DEBUG_TAG_PREFIX,
  EVIDENCE_LINE_COUNT,
  EVIDENCE_LINE_LENGTH,
  HARMLESS_CALLS,
  LOG_CALL_START,
  LOG_STREAM,
  LOG_WORD_START,
  PROBE_LINE_LIMIT,
  UNFINISHED_LINE,
} from './debug-probes.constants';
import { neutralizeHiddenCharacters } from './external-text';
import { redactText } from './redaction';

import type { ProbeEvidence, ProbeLine, ProbeRemoval } from './debug-probes.types';

const QUOTES = new Set(['"', "'", '`']);

/** The marker of one debug session. `random` is 12 hexadecimal characters. */
export function debugTag(random: string): string {
  return `${DEBUG_TAG_PREFIX}${random}`;
}

/** Where the bracket opened at `open` closes, skipping quoted text; -1 when it does not. */
function closingBracket(text: string, open: number): number {
  let depth = 0;
  let quote = '';
  for (let index = open; index < text.length; index += 1) {
    const character = text.charAt(index);
    if (quote !== '') {
      if (character === '\\') index += 1;
      else if (character === quote) quote = '';
    } else if (QUOTES.has(character)) quote = character;
    else if (character === '(') depth += 1;
    else if (character === ')') {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

/** True when nothing but an end of statement and a comment follows. */
function endsStatement(rest: string): boolean {
  const tail = rest.trim().replace(/^;/u, '').trimStart();
  return tail === '' || tail.startsWith('//') || tail.startsWith('#');
}

/** A value that calls something may be the user's own statement, wrapped in a log line. */
function callsOnlyHarmless(values: string): boolean {
  if (/\b(?:await|yield)\b|\+\+|[)\]]\(/u.test(values)) return false;
  return [...values.matchAll(/([\w$.]+)!?\(/gu)].every((match) =>
    HARMLESS_CALLS.has(match[1] ?? ''),
  );
}

function isLogCall(statement: string): boolean {
  const start = LOG_CALL_START.exec(statement);
  if (start === null) return false;
  const open = start[0].length - 1;
  const close = closingBracket(statement, open);
  if (close === -1) return false;
  return (
    endsStatement(statement.slice(close + 1)) && callsOnlyHarmless(statement.slice(open + 1, close))
  );
}

function isLogWord(statement: string): boolean {
  if (!LOG_WORD_START.test(statement)) return false;
  const command = statement.replace(/\s*>&2$/u, '').replace(/;$/u, '');
  return !/[;|&<>`(]/u.test(command);
}

/** A comment that holds words only. One that holds code may be the user's line, commented out. */
function isMarkerComment(statement: string): boolean {
  return /^(?:\/\/|#\s|--\s)/u.test(statement) && !/[(){};=]/u.test(statement);
}

function isLogStatement(statement: string): boolean {
  if (statement.length > PROBE_LINE_LIMIT) return false;
  return (
    isMarkerComment(statement) ||
    isLogCall(statement) ||
    isLogWord(statement) ||
    LOG_STREAM.test(statement)
  );
}

function indentOf(line: string): number {
  return line.length - line.trimStart().length;
}

function isComment(line: string): boolean {
  return /^(?:\/\/|#|\/?\*)/u.test(line.trimStart());
}

/** The nearest line in one direction that holds code and stays when the marked lines go. */
function neighbour(lines: readonly string[], from: number, step: 1 | -1, tag: string): string {
  for (let index = from + step; index >= 0 && index < lines.length; index += step) {
    const line = lines[index] ?? '';
    if (line.trim() !== '' && !line.includes(tag) && !isComment(line)) return line;
  }
  return '';
}

/** Whether the code around the line still means the same without it. */
function standsAlone(lines: readonly string[], index: number, tag: string): boolean {
  const above = neighbour(lines, index, -1, tag);
  const before = above.replace(/\s(?:\/\/|#).*$/u, '').trim();
  const indent = indentOf(lines[index] ?? '');
  const after = neighbour(lines, index, 1, tag);
  if (after.trimStart().startsWith('.')) return false;
  if (BARE_CONTROL_HEADER.test(before) && BARE_CONTROL_END.test(before)) return false;
  // The end of a condition written over several lines.
  if (before.endsWith(')') && indentOf(above) !== indent) return false;
  if (UNFINISHED_LINE.test(before)) return false;
  if (!BLOCK_OPENER.test(before)) return true;
  // The only statement of a Python or shell block: without it the block is a syntax error.
  return after !== '' && indentOf(after) >= indent;
}

/** Every line that carries the tag, and whether it can be deleted whole. */
export function findProbeLines(text: string, tag: string): readonly ProbeLine[] {
  if (!text.includes(tag)) return [];
  const lines = text.split(/\r\n|\n|\r/u);
  // Text that did not decode would be written back damaged.
  const readable = !text.includes('\uFFFD');
  return lines.flatMap((line, index) =>
    line.includes(tag)
      ? [
          {
            line: index + 1,
            text: line.trim(),
            removable: readable && isLogStatement(line.trim()) && standsAlone(lines, index, tag),
          },
        ]
      : [],
  );
}

/** The text without its removable marked lines. Every other byte stays, line endings included. */
export function removeProbeLines(text: string, tag: string): ProbeRemoval {
  const doomed = new Set(
    findProbeLines(text, tag)
      .filter(({ removable }) => removable)
      .map(({ line }) => line),
  );
  if (doomed.size === 0) return { content: text, removed: 0 };
  // Pieces alternate between a line and the line ending after it.
  const pieces = text.split(/(\r\n|\n|\r)/u);
  const content = pieces.filter((_piece, index) => !doomed.has(Math.floor(index / 2) + 1)).join('');
  return { content, removed: doomed.size };
}

/**
 * The marked lines of a program's output, and nothing else of it.
 *
 * Secrets are masked in the whole text before anything is cut, because half a
 * secret no longer looks like one. Every line is quoted, so none of them can
 * look like the end of the data.
 */
export function probeEvidence(output: string, tag: string): ProbeEvidence {
  const marked = neutralizeHiddenCharacters(redactText(output))
    .text.split(/[\n\r\u2028\u2029]+/u)
    .filter((line) => line.includes(tag));
  return {
    found: marked.length,
    text: marked
      .slice(-EVIDENCE_LINE_COUNT)
      .map((line) => `> ${line.trim().slice(0, EVIDENCE_LINE_LENGTH)}`)
      .join('\n'),
  };
}
