/** Letters Unicode placed outside the mathematical alphabets, before those existed. */
const DOUBLE_STRUCK_EXCEPTIONS: Readonly<Record<string, string>> = {
  C: 'ℂ',
  H: 'ℍ',
  N: 'ℕ',
  P: 'ℙ',
  Q: 'ℚ',
  R: 'ℝ',
  Z: 'ℤ',
};
const SCRIPT_EXCEPTIONS: Readonly<Record<string, string>> = {
  B: 'ℬ',
  E: 'ℰ',
  F: 'ℱ',
  H: 'ℋ',
  I: 'ℐ',
  L: 'ℒ',
  M: 'ℳ',
  R: 'ℛ',
};

interface MathAlphabet {
  readonly capital: number;
  readonly small: number | null;
  readonly digit: number | null;
  readonly exceptions: Readonly<Record<string, string>>;
}

const ALPHABETS: ReadonlyMap<string, MathAlphabet> = new Map([
  ['mathbf', { capital: 0x1d400, digit: 0x1d7ce, exceptions: {}, small: 0x1d41a }],
  [
    'mathbb',
    { capital: 0x1d538, digit: 0x1d7d8, exceptions: DOUBLE_STRUCK_EXCEPTIONS, small: 0x1d552 },
  ],
  ['mathcal', { capital: 0x1d49c, digit: null, exceptions: SCRIPT_EXCEPTIONS, small: null }],
]);

export function isMathAlphabet(command: string): boolean {
  return ALPHABETS.has(command);
}

/** Rewrites letters in one of the mathematical alphabets, or `null` when one has no such form. */
export function mathLetters(command: string, text: string): string | null {
  const alphabet = ALPHABETS.get(command);
  if (alphabet === undefined || text === '') return null;
  let result = '';
  for (const character of text) {
    const letter = mathLetter(alphabet, character);
    if (letter === null) return null;
    result += letter;
  }
  return result;
}

function mathLetter(alphabet: MathAlphabet, character: string): string | null {
  if (/^[A-Z]$/u.test(character)) {
    return (
      alphabet.exceptions[character] ??
      String.fromCodePoint(alphabet.capital + character.charCodeAt(0) - 65)
    );
  }
  const [first, base] = /^\d$/u.test(character)
    ? [48, alphabet.digit]
    : /^[a-z]$/u.test(character)
      ? [97, alphabet.small]
      : [0, null];
  return base === null ? null : String.fromCodePoint(base + character.charCodeAt(0) - first);
}
