import {
  COMMENT_HIDING_TOOL_NAMES,
  EXTERNAL_TEXT_MAX_DEPTH,
  EXTERNAL_TEXT_TOOL_NAMES,
  HIDDEN_CHARACTER_RANGES,
  HIDDEN_CONTENT_NOTE,
  KEPT_WHEN_ALONE,
  RENDERED_PROSE_KEYS,
  TERMINAL_STYLE_SEQUENCE,
} from './external-text.constants';

import type {
  NeutralizeContext,
  NeutralizedComments,
  NeutralizedText,
} from './external-text.types';

function isHidden(code: number): boolean {
  return HIDDEN_CHARACTER_RANGES.some(([from, to]) => code >= from && code <= to);
}

function codeAt(characters: readonly string[], index: number): number {
  return characters[index]?.codePointAt(0) ?? 0;
}

/** Where the run of hidden characters starting at `start` ends (exclusive). */
function runEnd(characters: readonly string[], start: number): number {
  let end = start + 1;
  while (end < characters.length && isHidden(codeAt(characters, end))) end += 1;
  return end;
}

function isHonestJoiner(characters: readonly string[], start: number, end: number): boolean {
  if (end - start !== 1 || !KEPT_WHEN_ALONE.has(codeAt(characters, start))) return false;
  return codeAt(characters, start - 1) > 0x7f;
}

/**
 * Replaces each run of invisible characters with a visible marker, so the model
 * reads no hidden words and still knows something was there.
 */
export function neutralizeHiddenCharacters(text: string): NeutralizedText {
  const characters = Array.from(text.replace(TERMINAL_STYLE_SEQUENCE, ''));
  const out: string[] = [];
  let removed = 0;
  let index = 0;
  while (index < characters.length) {
    if (!isHidden(codeAt(characters, index))) {
      out.push(characters[index] ?? '');
      index += 1;
      continue;
    }
    const end = runEnd(characters, index);
    if (isHonestJoiner(characters, index, end)) {
      out.push(characters[index] ?? '');
    } else {
      removed += end - index;
      out.push(`[hidden characters removed: ${String(end - index)}]`);
    }
    index = end;
  }
  return { text: out.join(''), removed };
}

/**
 * Replaces HTML comments with a marker. An unclosed one hides everything after
 * it when rendered, so it goes to the end. One forward pass and no regular
 * expression: a hostile body must not be able to make this slow.
 */
export function neutralizeHtmlComments(text: string): NeutralizedComments {
  const out: string[] = [];
  let cursor = 0;
  let removed = 0;
  let comments = 0;
  for (let open = text.indexOf('<!--'); open >= 0; open = text.indexOf('<!--', cursor)) {
    const close = text.indexOf('-->', open + 4);
    const end = close < 0 ? text.length : close + 3;
    out.push(
      text.slice(cursor, open),
      `[hidden comment removed: ${String(end - open)} characters]`,
    );
    removed += end - open;
    comments += 1;
    cursor = end;
  }
  out.push(text.slice(cursor));
  return { text: out.join(''), removed, comments };
}

function neutralizeString(value: string, key: string, context: NeutralizeContext): string {
  let text = value;
  if (context.stripsComments && RENDERED_PROSE_KEYS.has(key)) {
    const stripped = neutralizeHtmlComments(text);
    context.count.comments += stripped.comments;
    text = stripped.text;
  }
  const visible = neutralizeHiddenCharacters(text);
  context.count.characters += visible.removed;
  return visible.text;
}

function walk(value: unknown, key: string, depth: number, context: NeutralizeContext): unknown {
  if (typeof value === 'string') return neutralizeString(value, key, context);
  if (typeof value !== 'object' || value === null) return value;
  if (depth >= EXTERNAL_TEXT_MAX_DEPTH) return '[too deeply nested: dropped]';
  if (Array.isArray(value)) return value.map((entry) => walk(entry, key, depth + 1, context));
  return Object.fromEntries(
    Object.entries(value).map(([name, entry]) => [
      neutralizeString(name, '', context),
      walk(entry, name, depth + 1, context),
    ]),
  );
}

/**
 * The result of a tool as the model may see it. Tools that carry only local
 * content are returned untouched: an edit needs the exact bytes of a file.
 */
export function neutralizeExternalToolResult(toolName: string, value: unknown): unknown {
  if (!EXTERNAL_TEXT_TOOL_NAMES.has(toolName)) return value;
  const context: NeutralizeContext = {
    count: { characters: 0, comments: 0 },
    stripsComments: COMMENT_HIDING_TOOL_NAMES.has(toolName),
  };
  const clean = walk(value, '', 0, context);
  const found = context.count.characters + context.count.comments > 0;
  if (!found || typeof clean !== 'object' || clean === null || Array.isArray(clean)) return clean;
  return { ...clean, hiddenContentRemoved: { ...context.count, note: HIDDEN_CONTENT_NOTE } };
}
