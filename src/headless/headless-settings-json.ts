/** Index just past the string that starts at `start`, escapes included. */
function stringEnd(text: string, start: number): number {
  let end = start + 1;
  while (end < text.length && text.charAt(end) !== '"') end += text.charAt(end) === '\\' ? 2 : 1;
  return Math.min(end + 1, text.length);
}

function withoutComments(text: string): string {
  let out = '';
  let index = 0;
  while (index < text.length) {
    const char = text.charAt(index);
    const next = text.charAt(index + 1);
    if (char === '"') {
      const end = stringEnd(text, index);
      out += text.slice(index, end);
      index = end;
    } else if (char === '/' && next === '/') {
      while (index < text.length && text.charAt(index) !== '\n') index += 1;
    } else if (char === '/' && next === '*') {
      const end = text.indexOf('*/', index + 2);
      index = end === -1 ? text.length : end + 2;
      out += ' ';
    } else {
      out += char;
      index += 1;
    }
  }
  return out;
}

const TRAILING_COMMA = /,\s*[\]}]/uy;

function trailingComma(text: string, index: number): boolean {
  TRAILING_COMMA.lastIndex = index;
  return TRAILING_COMMA.test(text);
}

function withoutTrailingCommas(text: string): string {
  let out = '';
  let index = 0;
  while (index < text.length) {
    const char = text.charAt(index);
    if (char === '"') {
      const end = stringEnd(text, index);
      out += text.slice(index, end);
      index = end;
    } else if (char === ',' && trailingComma(text, index)) {
      index += 1;
    } else {
      out += char;
      index += 1;
    }
  }
  return out;
}

/**
 * JSON with the comments and trailing commas an editor's settings file allows
 * (JSONC), as plain JSON. String contents are left untouched, so a `//` in a URL
 * or a `,]` inside a string survives.
 */
export function stripJsonComments(text: string): string {
  return withoutTrailingCommas(withoutComments(text.replace(/^\uFEFF/u, '')));
}
