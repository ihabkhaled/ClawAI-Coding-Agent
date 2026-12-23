/** What the Git service cuts a diff at; a diff this long was not read to its end. */
export const REVIEW_DIFF_READ_LIMIT = 1_048_576;

/** The body of a header written for a new file Git does not track yet. */
export const UNTRACKED_FILE_NOTE =
  'new file (untracked; open it with workspace.files to read its content)';
