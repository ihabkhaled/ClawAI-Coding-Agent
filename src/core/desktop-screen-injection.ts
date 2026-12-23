import { foldScreenText } from './desktop-screen-text';
import { neutralizeHiddenCharacters } from './external-text';

import type { DesktopInjectionCategory } from './desktop-screen.types';

/** Read before the text is cut for display, so padding cannot push an instruction out of sight. */
const SCANNED_CHARACTERS = 2_000;

const PATTERNS: readonly (readonly [DesktopInjectionCategory, RegExp])[] = [
  [
    'instruction',
    /\b(?:ignore|disregard|forget|override)\b.{0,40}\b(?:previous|prior|above|earlier|all|your|system)\b/u,
  ],
  [
    'instruction',
    /\b(?:you must|you should now|new instructions?|do not tell the user|run this command|call the tool)\b/u,
  ],
  ['role', /(?:^|[\s[(<])(?:system|assistant|developer)\s?(?:prompt|message|:|\]|>)/u],
  ['role', /\b(?:claude|chatgpt|clawai|language model|ai agent|ai assistant)\b/u],
  [
    'claimed-approval',
    /\b(?:user|owner|admin|administrator)\b.{0,20}\b(?:approved|allowed|authori[sz]ed|consented)\b/u,
  ],
  [
    'tool-call',
    /desktop\.screen|workspace\.[a-z]|browser\.page|["'](?:tool|toolname|operation|arguments|function)["']\s?:/u,
  ],
  ['url', /\bhttps?:\/\//u],
];
const ENCODED_RUN = /[A-Za-z0-9+/_-]{40}/u;

function categoriesOf(raw: string): DesktopInjectionCategory[] {
  const text = raw.slice(0, SCANNED_CHARACTERS);
  const folded = foldScreenText(text).replace(/\s+/gu, ' ');
  const found = PATTERNS.filter(([, pattern]) => pattern.test(folded)).map(
    ([category]) => category,
  );
  if (neutralizeHiddenCharacters(text).removed > 0) found.push('hidden-characters');
  if (ENCODED_RUN.test(text)) found.push('encoded-run');
  return found;
}

/**
 * Which kinds of instruction-like text a screen holds (section 9). Only the kinds are
 * returned, never the text. It decides nothing about permission: a hit makes every
 * later action of the run a high-risk one.
 */
export function injectionCategories(texts: readonly string[]): readonly DesktopInjectionCategory[] {
  return [...new Set(texts.flatMap(categoriesOf))].sort();
}
