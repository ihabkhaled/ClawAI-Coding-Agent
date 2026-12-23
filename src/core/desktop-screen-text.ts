import { DESKTOP_LABEL_CHARACTERS } from './desktop-screen.constants';
import { neutralizeHiddenCharacters } from './external-text';
import { HIDDEN_CHARACTER_RANGES } from './external-text.constants';
import { redactText } from './redaction';

const WORD_CHARACTER = /[\p{L}\p{M}\p{N}]/u;
/** Scripts written without spaces: a word inside them has no edge to look for. */
const UNSPACED_SCRIPT = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;
/** Zero of each decimal digit set a card number could be written in to dodge the check. */
const DIGIT_ZEROS = [0x0660, 0x06f0, 0x0966, 0x0e50] as const;

function isHidden(character: string): boolean {
  const code = character.codePointAt(0) ?? 0;
  return HIDDEN_CHARACTER_RANGES.some(([from, to]) => code >= from && code <= to);
}

/** Text folded for matching: compatibility forms, letter case and invisible characters are gone. */
export function foldScreenText(text: string): string {
  return Array.from(text.normalize('NFKC'))
    .filter((character) => !isHidden(character))
    .join('')
    .toLowerCase();
}

/** Every decimal digit as ASCII, so `foldScreenText` plus this leaves one way to write a number. */
export function asciiDigits(text: string): string {
  return Array.from(text, (character) => {
    const code = character.codePointAt(0) ?? 0;
    const zero = DIGIT_ZEROS.find((start) => code >= start && code < start + 10);
    return zero === undefined ? character : String(code - zero);
  }).join('');
}

function standsAlone(text: string, start: number, end: number): boolean {
  const before = Array.from(text.slice(Math.max(0, start - 2), start)).at(-1) ?? '';
  const after = Array.from(text.slice(end, end + 2))[0] ?? '';
  return !WORD_CHARACTER.test(before) && !WORD_CHARACTER.test(after);
}

function containsWord(folded: string, word: string): boolean {
  const wanted = foldScreenText(word);
  if (UNSPACED_SCRIPT.test(wanted)) return folded.includes(wanted);
  for (let at = folded.indexOf(wanted); at >= 0; at = folded.indexOf(wanted, at + 1)) {
    if (standsAlone(folded, at, at + wanted.length)) return true;
  }
  return false;
}

/** Whether any listed word stands in the text as a word: `pay` is not in `display`. */
export function mentionsAny(text: string, words: readonly string[]): boolean {
  const folded = foldScreenText(text);
  return words.some((word) => containsWord(folded, word));
}

/** A window title or element name as the model and the user may see it: one line, redacted, short. */
export function screenLabel(raw: string): string {
  const visible = redactText(neutralizeHiddenCharacters(raw).text).replace(/\s+/gu, ' ').trim();
  const characters = Array.from(visible);
  return characters.length <= DESKTOP_LABEL_CHARACTERS
    ? visible
    : `${characters.slice(0, DESKTOP_LABEL_CHARACTERS - 1).join('')}…`;
}
