import { FENCE_LANGUAGE_IDS } from './chat-navigation.constants';
import { isSafeRelativeWorkspacePath, normalizeWorkspacePath } from './workspace-path-policy';

import type { CodeBlockTarget } from './code-block-target.types';

const NAMED_PATH_PATTERN = /(?:^|\s)(?:title|file|filename|path)=["']?([^"'\s]{1,200})/u;
const EXTENSION_PATTERN = /[^./]\.([A-Za-z0-9]{1,10})$/u;
const LANGUAGE_PATTERN = /^[a-z0-9][a-z0-9+#._-]{0,39}$/u;

function looksLikePath(word: string): boolean {
  return !/[={}[\]]/u.test(word) && (word.includes('/') || EXTENSION_PATTERN.test(word));
}

/** The path in `ts title="a.ts"`, `ts:src/a.ts`, `12:40:src/a.ts`, `ts src/a.ts` or `src/a.ts`. */
function pathIn(info: string, words: readonly string[]): string | undefined {
  const path =
    NAMED_PATH_PATTERN.exec(info)?.[1] ??
    words.map((word) => word.slice(word.lastIndexOf(':') + 1)).find(looksLikePath);
  return path !== undefined && isSafeRelativeWorkspacePath(path)
    ? normalizeWorkspacePath(path)
    : undefined;
}

/** The fence's own name for the language, or the path's extension when it gives none. */
function languageIn(words: readonly string[], path: string | undefined): string | undefined {
  const first = words[0] ?? '';
  const tag = looksLikePath(first) && !first.includes(':') ? '' : (first.split(/[:{]/u)[0] ?? '');
  const named = /^\d*$/u.test(tag) ? EXTENSION_PATTERN.exec(path ?? '')?.[1] : tag;
  const language = named?.toLowerCase();
  if (language === undefined || !LANGUAGE_PATTERN.test(language)) return undefined;
  return FENCE_LANGUAGE_IDS.get(language) ?? language;
}

/** Reads the text after the opening fence. A path the workspace rules refuse is left out. */
export function codeBlockTarget(info: string): CodeBlockTarget {
  const words = info.split(/\s+/u).filter((word) => word.length > 0);
  const path = pathIn(info, words);
  const language = languageIn(words, path);
  return {
    ...(path === undefined ? {} : { path }),
    ...(language === undefined ? {} : { language }),
  };
}

function withLineEnding(code: string, lineEnding: string): string {
  return code.replace(/\r\n|\r|\n/gu, lineEnding);
}

/** `text` with the characters from `start` to `end` replaced by the code. */
export function textWithInsertedCode(
  text: string,
  range: { readonly start: number; readonly end: number },
  code: string,
  lineEnding: string,
): string {
  return text.slice(0, range.start) + withLineEnding(code, lineEnding) + text.slice(range.end);
}

/** A whole file made of the code; it always ends with a line break. */
export function fileOfCode(code: string, lineEnding: string): string {
  return withLineEnding(code.endsWith('\n') ? code : `${code}\n`, lineEnding);
}

export function textWithAppendedCode(text: string, code: string, lineEnding: string): string {
  const separator = text.length === 0 || text.endsWith('\n') ? '' : lineEnding;
  return text + separator + fileOfCode(code, lineEnding);
}
