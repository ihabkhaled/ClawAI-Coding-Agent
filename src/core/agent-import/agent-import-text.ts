const FENCE = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/u;

export interface SplitFile {
  readonly header: ReadonlyMap<string, string>;
  readonly body: string;
}

function unquote(value: string): string {
  const quoted = /^(["'])([\s\S]*)\1$/u.exec(value);
  return quoted?.[2] ?? value;
}

/**
 * The `key: value` header a Markdown file may open with, and the rest.
 *
 * Not a YAML parser: the file is someone else's. A line it does not
 * understand is ignored, a list or a block value reads as its first line, and
 * the keys are lower-cased.
 */
export function splitMarkdown(content: string): SplitFile {
  const text = content.replace(/^\uFEFF/u, '');
  const match = FENCE.exec(text);
  const header = new Map<string, string>();
  if (match === null) return { header, body: text.trim() };
  for (const line of (match[1] ?? '').split(/\r?\n/u)) {
    const separator = line.indexOf(':');
    if (separator <= 0 || /^\s/u.test(line)) continue;
    const key = line.slice(0, separator).trim().toLowerCase();
    if (!header.has(key)) header.set(key, unquote(line.slice(separator + 1).trim()));
  }
  return { header, body: text.slice(match[0].length).trim() };
}

/** One line, so a value can sit in a header without opening a new key. */
export function oneLine(value: string): string {
  return value.replaceAll(/\s+/gu, ' ').trim();
}

/** A header value that is a real sentence, not YAML's `>` or `|` marker. */
export function plainValue(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const text = oneLine(value);
  return text === '' || /^[>|][+-]?$/u.test(text) ? undefined : text;
}

/** The first line of the body, for a description the file did not give. */
export function firstLine(body: string, limit: number): string {
  const line = body.split(/\r?\n/u).find((candidate) => candidate.trim() !== '') ?? '';
  return oneLine(line.replace(/^#+\s*/u, '')).slice(0, limit);
}

const ESCAPES: Readonly<Record<string, string>> = {
  n: '\n',
  t: '\t',
  r: '\r',
  '"': '"',
  '\\': '\\',
};

function unescapeBasic(text: string): string {
  return text
    .replaceAll(/\\\r?\n\s*/gu, '')
    .replaceAll(/\\u([0-9a-fA-F]{4})/gu, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replaceAll(/\\(.)/gsu, (_, char: string) => ESCAPES[char] ?? char);
}

function endOfBasic(rest: string): number {
  for (let index = 0; index < rest.length; index += 1) {
    if (rest[index] === '\\') index += 1;
    else if (rest[index] === '"') return index;
  }
  return -1;
}

interface Taken {
  readonly value: string;
  readonly next: number;
}

function takeMultiline(lines: readonly string[], index: number, quote: string): Taken | undefined {
  const opener = (lines[index] ?? '').slice((lines[index] ?? '').indexOf(quote) + quote.length);
  const parts: string[] = [opener];
  let at = index;
  for (;;) {
    const joined = parts.join('\n');
    const close = joined.indexOf(quote);
    if (close >= 0) {
      const raw = joined.slice(0, close).replace(/^\r?\n/u, '');
      return { value: quote === '"""' ? unescapeBasic(raw) : raw, next: at + 1 };
    }
    at += 1;
    if (at >= lines.length) return undefined;
    parts.push(lines[at] ?? '');
  }
}

function takeValue(lines: readonly string[], index: number, rest: string): Taken | undefined {
  if (rest.startsWith('"""')) return takeMultiline(lines, index, '"""');
  if (rest.startsWith("'''")) return takeMultiline(lines, index, "'''");
  if (rest.startsWith('"')) {
    const end = endOfBasic(rest.slice(1));
    return end < 0 ? undefined : { value: unescapeBasic(rest.slice(1, end + 1)), next: index + 1 };
  }
  if (rest.startsWith("'")) {
    const end = rest.indexOf("'", 1);
    return end < 0 ? undefined : { value: rest.slice(1, end), next: index + 1 };
  }
  return undefined;
}

/**
 * The top-level text values of a small TOML file: `key = "..."`, `'...'` and
 * the multi-line forms. Tables, arrays, numbers and anything else are not read.
 * That is enough for a Gemini command, which is `prompt` and `description`.
 */
export function readTomlStrings(text: string): ReadonlyMap<string, string> {
  const lines = text.replace(/^\uFEFF/u, '').split(/\r?\n/u);
  const found = new Map<string, string>();
  for (let index = 0; index < lines.length;) {
    const line = (lines[index] ?? '').trim();
    if (line.startsWith('[')) break;
    const pair = /^([A-Za-z_][\w-]*)\s*=\s*(.*)$/u.exec(line);
    const taken = pair === null ? undefined : takeValue(lines, index, pair[2] ?? '');
    if (pair !== null && taken !== undefined && !found.has(pair[1] ?? '')) {
      found.set(pair[1] ?? '', taken.value);
    }
    index = taken === undefined ? index + 1 : taken.next;
  }
  return found;
}
