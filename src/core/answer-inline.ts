import { bareAddress, safeAnswerLink } from './answer-link';
import { INLINE_PATTERN } from './answer-markdown.constants';

import type { PlacedParts, ReadInline } from './answer-markdown.types';
import type { AnswerRichPart } from './answer-rich-view.types';

/**
 * The inline parts of one run of text: code, bold, links and the formulas held out of it. Inside a
 * link's label (`linked`) no further link is read, so a label can never open somewhere else.
 */
export function inlineParts(
  text: string,
  placed: PlacedParts,
  linked = false,
): readonly AnswerRichPart[] {
  const parts: AnswerRichPart[] = [];
  let from = 0;
  for (const match of text.matchAll(INLINE_PATTERN)) {
    const read = readInline(match, text, placed, linked);
    if (read === undefined) continue;
    if (match.index > from) parts.push({ kind: 'text', text: text.slice(from, match.index) });
    parts.push(read.part);
    from = match.index + read.length;
  }
  if (from < text.length) parts.push({ kind: 'text', text: text.slice(from) });
  return parts;
}

/** What one match is, or `undefined` when it is only text after all. */
function readInline(
  match: RegExpExecArray,
  text: string,
  placed: PlacedParts,
  linked: boolean,
): ReadInline | undefined {
  const [whole, fenced, single, strong, held, label, target, angled, bare] = match;
  const length = whole.length;
  // A doubled span pads one space each side so that its own backticks can be written.
  const code = fenced?.replace(/^ ([\s\S]*) $/u, '$1') ?? single;
  if (code !== undefined) return { length, part: { kind: 'code', text: code } };
  if (strong !== undefined) {
    return { length, part: { children: inlineParts(strong, placed, linked), kind: 'strong' } };
  }
  if (held !== undefined) {
    return { length, part: placed[Number(held)] ?? { kind: 'text', text: whole } };
  }
  if (linked) return undefined;
  if (bare !== undefined) return readBare(bare, text.slice(match.index + length));
  if (angled !== undefined) return readNamed(angled, angled, length, placed);
  return readNamed(target ?? '', label ?? '', length, placed);
}

/** A link written with its own words, or between angle brackets. */
function readNamed(
  address: string,
  words: string,
  length: number,
  placed: PlacedParts,
): ReadInline | undefined {
  const href = safeAnswerLink(address);
  if (href === undefined) return undefined;
  return { length, part: { children: inlineParts(words, placed, true), href, kind: 'link' } };
}

function readBare(run: string, after: string): ReadInline | undefined {
  // Two characters: a letter outside the basic plane is a surrogate pair.
  const written = bareAddress(run, after.slice(0, 2));
  const href = written === undefined ? undefined : safeAnswerLink(written);
  if (written === undefined || href === undefined) return undefined;
  const children: readonly AnswerRichPart[] = [{ kind: 'text', text: written }];
  return { length: written.length, part: { children, href, kind: 'link' } };
}
