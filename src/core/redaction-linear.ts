/**
 * The two secret shapes a single pattern cannot find in linear time. Redaction
 * runs on every tool result, so its time must grow with the length of the text
 * and no faster, whatever the text holds.
 */
import {
  PRIVATE_KEY_BEGIN_PATTERN,
  PRIVATE_KEY_END_PATTERN,
  REDACTED,
  SIGNED_TOKEN_MIN_CHARACTERS,
  WEB_TOKEN_MIN_CHARACTERS,
  WEB_TOKEN_PARTS,
  WEB_TOKEN_RUN_PATTERN,
  WEB_TOKEN_START_PATTERN,
} from './redaction-linear.constants';

/**
 * Each `BEGIN … PRIVATE KEY` block up to its first end line. A block with no end was
 * cut short (a tail, a size limit), so everything after its header may be the key.
 */
export function redactPrivateKeys(text: string): string {
  const begin = new RegExp(PRIVATE_KEY_BEGIN_PATTERN);
  const end = new RegExp(PRIVATE_KEY_END_PATTERN);
  let result = '';
  let kept = 0;
  while (begin.exec(text) !== null) {
    const start = begin.lastIndex;
    const headerStart = text.lastIndexOf('-----BEGIN ', start);
    end.lastIndex = start;
    result += `${text.slice(kept, headerStart)}${REDACTED}`;
    if (end.exec(text) === null) return result;
    kept = end.lastIndex;
    begin.lastIndex = kept;
  }
  return result + text.slice(kept);
}

/**
 * True when a `BEGIN … PRIVATE KEY` header has no end line after it: the text shows only the
 * start of a key. Redaction hides such a block, but a caller that sends text onward decides
 * on the original, because a cut key means the text was never whole.
 */
export function hasUnterminatedPrivateKey(text: string): boolean {
  const begin = new RegExp(PRIVATE_KEY_BEGIN_PATTERN);
  const end = new RegExp(PRIVATE_KEY_END_PATTERN);
  while (begin.exec(text) !== null) {
    end.lastIndex = begin.lastIndex;
    if (end.exec(text) === null) return true;
    begin.lastIndex = end.lastIndex;
  }
  return false;
}

/** Where a token starts in `part`, or -1: `eyJ` at a word start with enough after it. */
function tokenStart(part: string, minimum = WEB_TOKEN_MIN_CHARACTERS): number {
  const at = WEB_TOKEN_START_PATTERN.exec(part)?.index ?? -1;
  return at >= 0 && part.length - at - 'eyJ'.length >= minimum ? at : -1;
}

function longEnough(part: string | undefined): boolean {
  return (part?.length ?? 0) >= WEB_TOKEN_MIN_CHARACTERS;
}

function redactTokensInRun(run: string): string {
  const parts = run.split('.');
  const out: string[] = [];
  let index = 0;
  while (index < parts.length) {
    const part = parts.at(index) ?? '';
    const start = tokenStart(part);
    if (start >= 0 && longEnough(parts.at(index + 1)) && longEnough(parts.at(index + 2))) {
      out.push(`${part.slice(0, start)}${REDACTED}`);
      index += WEB_TOKEN_PARTS;
    } else {
      out.push(part);
      index += 1;
    }
  }
  return out.join('.');
}

/** JSON web tokens: three dotted base64url parts, the first starting `eyJ`. */
export function redactWebTokens(text: string): string {
  return text.replace(WEB_TOKEN_RUN_PATTERN, redactTokensInRun);
}

function signedTokenIn(run: string): string | undefined {
  const parts = run.split('.');
  const minimum = SIGNED_TOKEN_MIN_CHARACTERS;
  for (let index = 0; index + 2 < parts.length; index += 1) {
    const [head = '', payload = '', signature = ''] = parts.slice(index, index + 3);
    const start = tokenStart(head, minimum);
    const signed = payload.startsWith('eyJ') && payload.length >= minimum + 'eyJ'.length;
    if (start >= 0 && signed && signature.length >= minimum) {
      return `${head.slice(start)}.${payload}.${signature}`;
    }
  }
  return undefined;
}

/** The first signed web token on a line, as the commit scan defines one. */
export function findSignedWebToken(line: string): string | undefined {
  for (const [run] of line.matchAll(WEB_TOKEN_RUN_PATTERN)) {
    const token = signedTokenIn(run);
    if (token !== undefined) return token;
  }
  return undefined;
}
