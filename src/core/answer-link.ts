import {
  ANSWER_LINK_ADDRESS_LETTER_PATTERN,
  ANSWER_LINK_BRACKETS,
  ANSWER_LINK_HOST_ONLY_PATTERN,
  ANSWER_LINK_LETTER_PATTERN,
  ANSWER_LINK_MAX_LENGTH,
  ANSWER_LINK_SCHEME_PATTERN,
  ANSWER_LINK_TRAILING_PUNCTUATION,
  ANSWER_LINK_UNSAFE_PATTERN,
} from './answer-link.constants';

/**
 * The address a link in an answer may open, normalized, or `undefined` when it must stay text. Only
 * `http` and `https`, never with a user name or password in it (`https://bank.com@evil.test`). Both
 * the parser and the host that opens it ask here: the panel is never trusted with the decision.
 */
export function safeAnswerLink(value: string): string | undefined {
  if (value.length > ANSWER_LINK_MAX_LENGTH || ANSWER_LINK_UNSAFE_PATTERN.test(value)) {
    return undefined;
  }
  if (!ANSWER_LINK_SCHEME_PATTERN.test(value)) return undefined;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return undefined;
  }
  if (url.username !== '' || url.password !== '') return undefined;
  return url.href.length <= ANSWER_LINK_MAX_LENGTH ? url.href : undefined;
}

/**
 * The address inside a run of characters found in a sentence: without the full stop or bracket that
 * belongs to the sentence. `after` is what follows the run; when the address visibly carries on into
 * letters the run does not hold (an internationalized address), nothing is linked, because half an
 * address would open the wrong page.
 */
export function bareAddress(run: string, after: string): string | undefined {
  if (ANSWER_LINK_LETTER_PATTERN.test(after)) {
    const proseFollows =
      !ANSWER_LINK_ADDRESS_LETTER_PATTERN.test(after) && ANSWER_LINK_HOST_ONLY_PATTERN.test(run);
    if (!proseFollows) return undefined;
  }
  return run.slice(0, addressEnd(run));
}

function addressEnd(run: string): number {
  // How many more of each closing bracket there are than openers, counted once.
  const extra = new Map<string, number>();
  for (const [close, open] of Object.entries(ANSWER_LINK_BRACKETS)) {
    extra.set(close, run.split(close).length - run.split(open).length);
  }
  let end = run.length;
  while (end > 0) {
    const last = run.charAt(end - 1);
    const surplus = extra.get(last) ?? 0;
    if (surplus > 0) extra.set(last, surplus - 1);
    else if (!ANSWER_LINK_TRAILING_PUNCTUATION.has(last)) break;
    end -= 1;
  }
  return end;
}
