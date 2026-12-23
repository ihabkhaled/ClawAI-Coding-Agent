import { asciiDigits, foldScreenText, mentionsAny } from './desktop-screen-text';
import { DESKTOP_RULES } from './desktop-screen.constants';
import { HIDDEN_CHARACTER_RANGES } from './external-text.constants';
import { redactText } from './redaction';

import type { DesktopOperation } from './desktop-screen.schema';
import type { DesktopDenialCode, DesktopTarget } from './desktop-screen.types';

const CARD_DIGITS_MIN = 13;
const CARD_DIGITS_MAX = 19;
/** Digits with the separators people put in card numbers. */
const DIGIT_RUN = /\d(?:[\s._/-]{0,3}\d){12,}/gu;

function passesLuhn(digits: string): boolean {
  let sum = 0;
  for (let index = 0; index < digits.length; index += 1) {
    const digit = Number(digits.charAt(digits.length - 1 - index));
    const doubled = index % 2 === 0 ? digit : digit * 2;
    sum += doubled > 9 ? doubled - 9 : doubled;
  }
  return sum % 10 === 0;
}

function holdsCard(digits: string): boolean {
  for (let start = 0; start + CARD_DIGITS_MIN <= digits.length; start += 1) {
    const longest = Math.min(CARD_DIGITS_MAX, digits.length - start);
    for (let length = CARD_DIGITS_MIN; length <= longest; length += 1) {
      if (passesLuhn(digits.slice(start, start + length))) return true;
    }
  }
  return false;
}

/** True when the text holds a run of digits that passes the card checksum, however it is spaced. */
export function holdsCardNumber(text: string): boolean {
  const plain = asciiDigits(foldScreenText(text));
  return [...plain.matchAll(DIGIT_RUN)].some(([run]) => holdsCard(run.replace(/\D/gu, '')));
}

function holdsControlCharacter(text: string): boolean {
  return Array.from(text).some((character) => {
    const code = character.codePointAt(0) ?? 0;
    // A newline or tab inside `type` presses a button without the approval a `key` call gets.
    if (code < 0x20) return true;
    return HIDDEN_CHARACTER_RANGES.some(([from, to]) => code >= from && code <= to);
  });
}

/**
 * Why this text may not be typed anywhere, or undefined. `typedBefore` is the tail
 * of what this run already typed, so a card or a key cannot be sent in pieces.
 */
export function typedTextDenial(text: string, typedBefore = ''): DesktopDenialCode | undefined {
  if (holdsControlCharacter(text)) return 'CONTROL_CHARACTERS';
  const joined = `${typedBefore}${text}`;
  if (holdsCardNumber(text) || holdsCardNumber(joined)) return 'CARD_NUMBER';
  if (redactText(text) !== text || redactText(joined) !== joined) return 'SECRET_TEXT';
  return undefined;
}

/** Why a whole window is out of reach, from its app name and title. */
export function windowDenial(
  window: Pick<DesktopTarget, 'app' | 'title'>,
  allowTerminals: boolean,
): DesktopDenialCode | undefined {
  const text = `${window.app}\n${window.title}`;
  const words = DESKTOP_RULES.words;
  if (mentionsAny(text, words.captcha)) return 'CAPTCHA';
  if (mentionsAny(text, words.security)) return 'SECURITY_PROMPT';
  if (mentionsAny(text, words.payment)) return 'PAYMENT_TARGET';
  if (mentionsAny(text, words.system)) return 'SYSTEM_WINDOW';
  if (!allowTerminals && mentionsAny(text, words.terminal)) return 'TERMINAL_WINDOW';
  return undefined;
}

function elementDenial(target: DesktopTarget): DesktopDenialCode | undefined {
  const words = DESKTOP_RULES.words;
  if (mentionsAny(target.name, words.captcha)) return 'CAPTCHA';
  if (target.secure || DESKTOP_RULES.secureRoles.includes(foldScreenText(target.role)))
    return 'SECRET_FIELD';
  if (target.editable && mentionsAny(target.name, words.secret)) return 'SECRET_FIELD';
  if (target.editable && mentionsAny(target.name, words.payment)) return 'PAYMENT_TARGET';
  return undefined;
}

/**
 * The hard denials of section 8, below approval: no answer of the user reaches past
 * them. A target the accessibility tree cannot name cannot be checked, so it is refused.
 */
export function targetDenial(
  operation: DesktopOperation['operation'],
  target: DesktopTarget,
  allowTerminals: boolean,
): DesktopDenialCode | undefined {
  const window = windowDenial(target, allowTerminals);
  if (window !== undefined) return window;
  if (operation === 'focus') return undefined;
  if (!target.known) return 'TARGET_UNKNOWN';
  const element = elementDenial(target);
  if (element !== undefined) return element;
  return operation === 'type' && !target.editable ? 'TARGET_NOT_EDITABLE' : undefined;
}
