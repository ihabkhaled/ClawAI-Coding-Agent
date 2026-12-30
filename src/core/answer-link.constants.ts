// invariant(wire): the longest address the panel may ask the host to open.
export const ANSWER_LINK_MAX_LENGTH = 2000;

export const ANSWER_LINK_SCHEME_PATTERN = /^https?:\/\//iu;

/** Spaces, control characters and invisible format characters (bidi overrides) can disguise one. */
export const ANSWER_LINK_UNSAFE_PATTERN = /[\s\p{Cc}\p{Cf}]/u;

/** Sentence punctuation that follows an address rather than belonging to it. */
export const ANSWER_LINK_TRAILING_PUNCTUATION = new Set(['.', ',', ';', ':', '!', '?', "'", '*']);

/** A closing bracket ends the address only when the address did not open it. */
export const ANSWER_LINK_BRACKETS: Readonly<Record<string, string>> = {
  ')': '(',
  ']': '[',
  '}': '{',
};

/** A letter of an alphabet that web addresses are also written in: the address carries on. */
export const ANSWER_LINK_ADDRESS_LETTER_PATTERN =
  /^[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{M}]/u;
export const ANSWER_LINK_LETTER_PATTERN = /^\p{L}/u;
/** `https://host` or `https://host:port`, with nothing after it. */
export const ANSWER_LINK_HOST_ONLY_PATTERN = /^https?:\/\/[A-Za-z0-9.-]*[A-Za-z0-9](?::\d{1,5})?$/u;
