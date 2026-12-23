import { SCOPED_RULE_HEADER_KEYS, SCOPED_RULE_HEADER_LINES } from './scoped-rule.constants';

import type { RuleHeader } from './scoped-rule.types';

const FENCE = '---';

type HeaderFields = Map<string, readonly string[]>;

/** The field the last line belonged to. */
interface OpenField {
  readonly key: string;
  /** Whether `- item` lines may still follow. */
  readonly list: boolean;
}

/** A quote counts only at the start of a value, so an apostrophe inside a word is text. */
function opensQuote(char: string, piece: string): boolean {
  return (char === '"' || char === "'") && piece.trim() === '';
}

function startsComment(char: string, piece: string): boolean {
  return char === '#' && (piece === '' || piece.endsWith(' ') || piece.endsWith('\t'));
}

/**
 * Splits a comma separated value, leaving commas inside quotes and `{a,b}`
 * alone and stopping at a ` # comment`.
 */
function splitList(text: string): string[] {
  const pieces: string[] = [];
  let piece = '';
  let quote = '';
  let depth = 0;
  for (const char of text) {
    if (quote !== '') {
      if (char === quote) quote = '';
    } else if (opensQuote(char, piece)) {
      quote = char;
    } else if (startsComment(char, piece)) {
      break;
    } else if (char === '{') {
      depth += 1;
    } else if (char === '}') {
      depth = Math.max(0, depth - 1);
    } else if (char === ',' && depth === 0) {
      pieces.push(piece);
      piece = '';
      continue;
    }
    piece += char;
  }
  return [...pieces, piece].map((entry) => entry.trim()).filter((entry) => entry !== '');
}

/** The text of one value without its quotes, or nothing when a quote is not closed properly. */
function unquoted(text: string): string | undefined {
  const quote = text.charAt(0);
  if (quote !== '"' && quote !== "'") return text;
  return text.length > 1 && text.indexOf(quote, 1) === text.length - 1
    ? text.slice(1, -1)
    : undefined;
}

/** `a`, `"a,b"`, `a, b` and `["a", "b"]` as a list; nothing when it cannot be read. */
function parseValue(raw: string): readonly string[] | undefined {
  let value = raw.trim();
  if (value.startsWith('[')) {
    const end = value.lastIndexOf(']');
    const rest = value.slice(end + 1).trim();
    if (end < 0 || (rest !== '' && !rest.startsWith('#'))) return undefined;
    value = value.slice(1, end);
  }
  const values: string[] = [];
  for (const piece of splitList(value)) {
    const text = unquoted(piece);
    if (text === undefined) return undefined;
    values.push(...splitList(text));
  }
  return values;
}

/** Adds a `- item` line to the open field; one under a field that is not read is skipped. */
function readItem(
  text: string,
  open: OpenField | undefined,
  fields: HeaderFields,
): OpenField | undefined {
  if (open === undefined || !SCOPED_RULE_HEADER_KEYS.has(open.key)) return open;
  const values = parseValue(text.slice(1));
  if (!open.list || values === undefined) return undefined;
  fields.set(open.key, [...(fields.get(open.key) ?? []), ...values]);
  return open;
}

/** Reads a `key: value` line. */
function readField(text: string, fields: HeaderFields): OpenField | undefined {
  const separator = text.indexOf(':');
  if (separator <= 0) return undefined;
  const key = text.slice(0, separator).trim().toLowerCase();
  if (!SCOPED_RULE_HEADER_KEYS.has(key)) return { key, list: false };
  const rest = text.slice(separator + 1).trim();
  const values = parseValue(rest);
  if (values === undefined || fields.has(key)) return undefined;
  fields.set(key, values);
  return { key, list: rest === '' || rest.startsWith('#') };
}

/** Reads one header line into `fields`. The result is the open field, or nothing for a bad line. */
function readLine(
  line: string,
  open: OpenField | undefined,
  fields: HeaderFields,
): OpenField | undefined {
  const text = line.trim();
  if (text === '-' || text.startsWith('- ')) return readItem(text, open, fields);
  if (!/^\s/u.test(line)) return readField(text, fields);
  // An indented line belongs to the field above it, which matters only for a field we read.
  return open !== undefined && SCOPED_RULE_HEADER_KEYS.has(open.key) ? undefined : open;
}

/**
 * Reads the header a rule file may open with.
 *
 * Deliberately not a YAML parser, for the reason given in `skill-definition.ts`:
 * the file is repository text and five fields matter. A field it does not know
 * is skipped; a field it does know but cannot read makes the header broken, so
 * a rule meant for a few files is never applied to all of them by accident.
 */
export function parseRuleHeader(content: string): RuleHeader {
  const text = content.startsWith('\uFEFF') ? content.slice(1) : content;
  const lines = text.split(/\r?\n/u);
  if (lines[0]?.trimEnd() !== FENCE) return { kind: 'none', body: text };
  const end = lines.findIndex((line, index) => index > 0 && line.trimEnd() === FENCE);
  if (end < 0 || end > SCOPED_RULE_HEADER_LINES) return { kind: 'broken' };
  const fields: HeaderFields = new Map();
  let open: OpenField | undefined;
  for (const line of lines.slice(1, end)) {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) continue;
    open = readLine(line, open, fields);
    if (open === undefined) return { kind: 'broken' };
  }
  return { kind: 'fields', fields, body: lines.slice(end + 1).join('\n') };
}
