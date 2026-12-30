import {
  DIRECTION_IGNORED_TEXT_PATTERN,
  RTL_CHARACTER_PATTERN,
  RTL_LETTER_SHARE_THRESHOLD,
  STRONG_LETTER_PATTERN,
} from './text-direction.constants';

import type { TextDirection } from './text-direction.types';

/** True when the text holds at least one right-to-left letter. */
export function hasRtlLetter(text: string): boolean {
  return (text.match(STRONG_LETTER_PATTERN) ?? []).some((letter) =>
    RTL_CHARACTER_PATTERN.test(letter),
  );
}

/**
 * The base direction of one block of text: right to left when its first strong letter is RTL, or
 * when RTL letters are at least 30% of all letters. Inline code and URLs do not vote. `undefined`
 * means "no letters, inherit".
 */
export function resolveTextDirection(text: string): TextDirection | undefined {
  const letters =
    text.replace(DIRECTION_IGNORED_TEXT_PATTERN, ' ').match(STRONG_LETTER_PATTERN) ?? [];
  const [first] = letters;
  if (first === undefined) return undefined;
  if (RTL_CHARACTER_PATTERN.test(first)) return 'rtl';
  const rtlCount = letters.filter((letter) => RTL_CHARACTER_PATTERN.test(letter)).length;
  return rtlCount / letters.length >= RTL_LETTER_SHARE_THRESHOLD ? 'rtl' : 'ltr';
}
