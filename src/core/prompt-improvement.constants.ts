/** The message box's own limit, so a rewrite always fits back into it. */
export const PROMPT_IMPROVER_TEXT_LIMIT = 20_000;

/** Letters of one writing system each; Chinese and Japanese share characters, so they count as one. */
export const NON_LATIN_SCRIPTS: readonly RegExp[] = [
  /\p{Script=Arabic}/gu,
  /\p{Script=Cyrillic}/gu,
  /\p{Script=Devanagari}/gu,
  /\p{Script=Greek}/gu,
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu,
  /\p{Script=Hangul}/gu,
  /\p{Script=Hebrew}/gu,
  /\p{Script=Thai}/gu,
];

export const LATIN_LETTER = /\p{Script=Latin}/gu;

/** What sentence or markdown punctuation may wrap a word without being part of it. */
export const WORD_OPENERS = '([{<"\'`*';
export const WORD_CLOSERS = '.,;:!?>}]"\'`*';

/** Words that must come back exactly: paths, file names, options and code names. */
export const EXACT_WORD_SHAPES: readonly RegExp[] = [
  /^(?:\.{1,2}|~)[\\/]/u,
  /[\w-]{2}\.[a-z][a-z0-9]{0,7}(?:[:#][\w:-]*)?$/u,
  // A one-letter file name (`src/a.ts`) is a path by its folder, which the two-character rule misses.
  /[\\/][\w-]\.[a-z][a-z0-9]{0,7}(?:[:#][\w:-]*)?$/u,
  /^--[a-z]/iu,
  /[a-z0-9]_[a-z0-9]/iu,
  /^[a-z]+[A-Z]/u,
  /\w\(\)/u,
];
