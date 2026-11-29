/** How long one file may take to search before the pattern is refused. */
export const SEARCH_FILE_TIME_LIMIT_MS = 2_000;

export const SEARCH_TOO_SLOW_MESSAGE =
  'The search pattern took too long and was stopped. Use a simpler pattern without several wildcards in a row, or search for literal text.';
