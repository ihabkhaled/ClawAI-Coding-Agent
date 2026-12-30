/** A rich block is held out of the Markdown text as this, so it is never read as Markdown. */
export const PLACEHOLDER_MARK = '\u0000';

// Bounded runs and no backreference, so a wall of backticks or stars stays linear. Bold hugs its
// words and does not touch a letter, digit or slash, so "2**8" and "src/**" stay as written. The
// boundary is ASCII only: Chinese, Japanese and Thai put no spaces around bold words.
export const INLINE_PATTERN =
  /(?<!`)``(?!`)((?:[^`\n]|`(?!`)){1,1000})``(?!`)|`([^`\n]{1,1000})`|(?<![A-Za-z0-9_*/\\])\*\*(?=[^\s*])([^*\n]{0,999}[^\s*])\*\*(?![A-Za-z0-9_*/\\])|\0(\d{1,6})\0/gu;
export const MARKDOWN_PATTERN =
  /`[^`\n]+`|\*\*[^*\n]+\*\*|^ {0,3}(?:`{3,}[^`\n]*$|~{3,}|#{1,6} |\|)|^[ \t]{0,12}(?:[-*+]|\d{1,9}[.)]) /mu;
/** An opener: the fence characters, then a line that holds no backtick of its own. */
export const FENCE_PATTERN = /^ {0,3}(`{3,}|~{3,})[^`\n]*$/u;
/** A fence inside a list item, at any indent, with the same rule for its opener. */
export const ITEM_FENCE_PATTERN = /^[ \t]*(`{3,}|~{3,})[^`\n]*$/u;
/** A closing line: the fence characters and whitespace only, so an inner fence with a language stays code. */
export const FENCE_CLOSE_PATTERN = /^[ \t]*(?<fence>`{3,}|~{3,})[ \t]*$/u;
// The captured text starts with a non-space, so the spaces before it are never tried twice.
export const HEADING_PATTERN = /^ {0,3}(#{1,6})[ \t]+((?:[^ \t].*)?)$/u;
export const LIST_PATTERN = /^([ \t]{0,12})(?:[-*+]|(\d{1,9})[.)])[ \t]+((?:[^ \t].*)?)$/u;
export const TABLE_PATTERN = /^ {0,3}\|/u;
/** A placeholder alone on a line. */
export const BLOCK_PLACEHOLDER_PATTERN = /^\s*\0(\d{1,6})\0\s*$/u;
/** Every placeholder in a piece of code or a table. */
export const HELD_PATTERN = /\0(\d{1,6})\0/gu;
