import { neutralizeHiddenCharacters } from './external-text';
import { lineBefore } from './inline-completion-window';
import {
  INLINE_ANSWER_CHARACTERS,
  INLINE_ANSWER_LINES,
  INLINE_NOTHING,
} from './inline-completion.constants';

import type { InlineCompletionWindow } from './inline-completion.types';

const FENCE = '```';
const MASK = '[REDACTED]';
/** Fewer typed characters than this match by chance. */
const REPEATED_LINE_MINIMUM = 3;

function isFence(line: string): boolean {
  return line.trimStart().startsWith(FENCE);
}

/** The inside of a fenced answer; Markdown may hold a fence of its own further down. */
function withoutFence(text: string, languageId: string): string {
  const lines = text.split('\n');
  const first = lines.findIndex((line) => line.trim().length > 0);
  const opening =
    isFence(lines[first] ?? '') || languageId === 'markdown' ? first : lines.findIndex(isFence);
  if (!isFence(lines[opening] ?? '')) return text;
  const closing = lines.findIndex((line, index) => index > opening && line.trim() === FENCE);
  return lines.slice(opening + 1, closing < 0 ? lines.length : closing).join('\n');
}

/** Models often start again from the beginning of the line being typed. */
function withoutRepeatedLine(text: string, line: string): string {
  const typed = line.trimStart();
  if (typed.length === 0) {
    const body = text.replace(/^\n+/u, '');
    return body.startsWith(line) ? body.slice(line.length) : body;
  }
  const body = text.trimStart();
  return typed.length >= REPEATED_LINE_MINIMUM && body.startsWith(typed)
    ? body.slice(typed.length)
    : text;
}

/** Opening brackets minus closing ones. */
function openBrackets(text: string): number {
  let open = 0;
  for (const character of text) {
    if ('([{'.includes(character)) open += 1;
    else if (')]}'.includes(character)) open -= 1;
  }
  return open;
}

/**
 * Drops the end of the answer when the file already has it after the cursor.
 *
 * `foo()` before an existing `)` keeps its own bracket: cutting is only right
 * when it does not leave a bracket open that the answer had closed.
 */
function withoutRepeatedSuffix(text: string, after: string): string {
  const allowedOpen = Math.max(0, openBrackets(text));
  for (let length = Math.min(text.length, after.length); length > 0; length -= 1) {
    if (!after.startsWith(text.slice(-length))) continue;
    const kept = text.slice(0, -length);
    if (openBrackets(kept) <= allowedOpen) return kept;
  }
  return text;
}

function bounded(text: string): string {
  const lines = text.split('\n').slice(0, INLINE_ANSWER_LINES).join('\n');
  if (lines.length <= INLINE_ANSWER_CHARACTERS) return lines;
  return lines.slice(0, Math.max(0, lines.lastIndexOf('\n', INLINE_ANSWER_CHARACTERS)));
}

/**
 * The text to offer at the cursor, or an empty string for nothing.
 *
 * An answer with invisible characters is dropped whole: a person accepts what
 * they see, and hidden or direction-changing characters make code read as
 * something it is not.
 */
export function completionText(
  answer: string,
  window: InlineCompletionWindow,
  languageId: string,
): string {
  const plain = answer.replaceAll('\r\n', '\n');
  if (plain.includes(INLINE_NOTHING) || plain.includes(MASK)) return '';
  if (neutralizeHiddenCharacters(plain).text !== plain) return '';
  const inserted = withoutRepeatedLine(withoutFence(plain, languageId), lineBefore(window));
  return bounded(withoutRepeatedSuffix(inserted.trimEnd(), window.after)).trimEnd();
}
