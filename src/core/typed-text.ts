import type { TextReplacement, TextSpan } from './typed-text.types';

function survivingParts(span: TextSpan, change: TextReplacement): TextSpan[] {
  const removedEnd = change.offset + change.removed;
  const shift = change.inserted - change.removed;
  if (span.end <= change.offset) return [span];
  if (span.start >= removedEnd) return [{ start: span.start + shift, end: span.end + shift }];
  const parts: TextSpan[] = [];
  if (span.start < change.offset) parts.push({ start: span.start, end: change.offset });
  if (span.end > removedEnd) {
    parts.push({ start: change.offset + change.inserted, end: span.end + shift });
  }
  return parts;
}

/**
 * Moves the spans with a change. Text the change brought in is in none of them,
 * so whatever a tool, a paste or a reload wrote never counts as typed.
 */
export function moveSpans(spans: readonly TextSpan[], change: TextReplacement): TextSpan[] {
  return spans.flatMap((span) => survivingParts(span, change));
}

/** Adds a span and joins the ones that touch, so typing a word leaves one span. */
export function addSpan(spans: readonly TextSpan[], added: TextSpan): TextSpan[] {
  const joined: TextSpan[] = [];
  for (const span of [...spans, added].sort((left, right) => left.start - right.start)) {
    const last = joined.at(-1);
    if (last === undefined || span.start > last.end) joined.push(span);
    else joined[joined.length - 1] = { start: last.start, end: Math.max(last.end, span.end) };
  }
  return joined;
}

/** Whether one span holds the whole range. */
export function covers(spans: readonly TextSpan[], range: TextSpan): boolean {
  return spans.some((span) => span.start <= range.start && span.end >= range.end);
}
