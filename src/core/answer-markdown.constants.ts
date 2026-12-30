/** A rich block is held out of the Markdown text as this, so it is never read as Markdown. */
export const PLACEHOLDER_MARK = '\u0000';

// Bounded runs and no backreference, so a wall of backticks or stars stays linear. Bold hugs its
// words and does not touch a letter, digit or slash, so "2**8" and "src/**" stay as written. The
// boundary is ASCII only: Chinese, Japanese and Thai put no spaces around bold words.
// Links come last: `[label](address)` (an image too: nothing is ever loaded), `<address>`, and an
// address standing in a sentence. Every run is bounded. The characters an address may hold are
// written out, not as ranges: CodeQL reports a range that crosses letters and signs.
// Italics and struck words follow the same boundary, so `snake_case`, `*.ts,*.js` and `2*3*4` stay as written.
export const INLINE_PATTERN =
  /(?<!`)``(?!`)((?:[^`\n]|`(?!`)){1,1000})``(?!`)|`([^`\n]{1,1000})`|(?<![A-Za-z0-9_*/\\])\*\*(?=[^\s*])([^*\n]{0,999}[^\s*])\*\*(?![A-Za-z0-9_*/\\])|\0(\d{1,6})\0|!?\[([^[\]\n]{1,500})\]\((https?:\/\/(?:[^\s()<>\0]|\([^\s()<>\0]{0,200}\)){1,2000})(?:[ \t]{1,20}"[^"\n]{0,300}")?\)|<(https?:\/\/[^\s<>\0]{1,2000})>|(?<![A-Za-z0-9])(https?:\/\/[\w!#$%&'()*+,\-./:;=?@[\]^{|}~]{1,2000})|(?<![A-Za-z0-9_*/\\])\*(?=[^\s*.])([^*\n]{0,999}[^\s*])\*(?![A-Za-z0-9_*/\\]|\.[A-Za-z0-9])|(?<![A-Za-z0-9_*/\\.])_(?=[^\s_])([^_\n]{0,999}[^\s_])_(?![A-Za-z0-9_*/\\]|\.[A-Za-z0-9])|(?<!~)~~(?=[^\s~])([^~\n]{0,999}[^\s~])~~(?!~)/gu;
export const MARKDOWN_PATTERN =
  /`[^`\n]+`|\*\*[^*\n]+\*\*|https?:\/\/|-:?[ \t]*\||~~[^~\n]+~~|(?<![A-Za-z0-9_*/\\])(?:\*[^\s*]|_[^\s_])|^ {0,3}(?:>|(?:-{3,}|\*{3,}|_{3,})[ \t]*$|`{3,}[^`\n]*$|~{3,}|#{1,6} |\|)|^[ \t]{0,12}(?:[-*+]|\d{1,9}[.)]) /mu;
/** An opener: the fence characters, then a line that holds no backtick of its own. */
export const FENCE_PATTERN = /^ {0,3}(`{3,}|~{3,})[^`\n]*$/u;
/** A fence inside a list item, at any indent, with the same rule for its opener. */
export const ITEM_FENCE_PATTERN = /^[ \t]*(`{3,}|~{3,})[^`\n]*$/u;
/** A closing line: the fence characters and whitespace only, so an inner fence with a language stays code. */
export const FENCE_CLOSE_PATTERN = /^[ \t]*(?<fence>`{3,}|~{3,})[ \t]*$/u;
// The captured text starts with a non-space, so the spaces before it are never tried twice.
export const HEADING_PATTERN = /^ {0,3}(#{1,6})[ \t]+((?:[^ \t].*)?)$/u;
export const LIST_PATTERN = /^([ \t]{0,12})(?:[-*+]|(\d{1,9})[.)])[ \t]+((?:[^ \t].*)?)$/u;
export const QUOTE_PATTERN = /^ {0,3}>[ \t]?/u;
/** A line of dashes, stars or underscores alone. */
export const RULE_PATTERN = /^ {0,3}(?:-{3,}|\*{3,}|_{3,})[ \t]*$/u;
/** The box that opens a task in a list. */
export const TASK_PATTERN = /^\[([ xX])\][ \t]+/u;
// invariant(wire): quotes inside quotes past this stay as typed, so the parser never recurses without end.
export const ANSWER_QUOTE_MAX_DEPTH = 5;
export const TABLE_PATTERN = /^ {0,3}\|/u;
/** A placeholder alone on a line. */
export const BLOCK_PLACEHOLDER_PATTERN = /^\s*\0(\d{1,6})\0\s*$/u;
/** Every placeholder in a piece of code or a table. */
export const HELD_PATTERN = /\0(\d{1,6})\0/gu;

/** One cell of the line under a table's header: dashes, with a colon where the column is aligned. */
export const TABLE_DELIMITER_CELL_PATTERN = /^:?-+:?$/u;
// invariant(wire): past these a table is shown as typed, so the panel never builds a huge grid.
export const ANSWER_TABLE_MAX_COLUMNS = 30;
export const ANSWER_TABLE_MAX_ROWS = 500;
