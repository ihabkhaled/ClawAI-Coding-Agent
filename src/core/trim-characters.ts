/**
 * Removes characters from the ends of a string in one pass.
 *
 * The obvious pattern, `/x+$/`, is tried again from every position of a long run
 * that is not at the end, so its time grows with the square of the length: text
 * from a file or a web page could freeze the editor for minutes with it.
 */
export function trimTrailing(text: string, characters: string): string {
  let end = text.length;
  while (end > 0 && characters.includes(text.charAt(end - 1))) end -= 1;
  return text.slice(0, end);
}

/** `trimTrailing` at both ends. */
export function trimEnds(text: string, characters: string): string {
  const trimmed = trimTrailing(text, characters);
  let start = 0;
  while (start < trimmed.length && characters.includes(trimmed.charAt(start))) start += 1;
  return trimmed.slice(start);
}
