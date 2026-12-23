/** Past this many differing lines the changed region is reviewed as one block; it bounds the diff's memory. */
export const MAX_DIFF_DISTANCE = 1_000;

/** More separate blocks than this in one file is a rewrite, reviewed as one change. */
export const MAX_CHANGES_PER_FILE = 100;

/** The most changes one review lists. Later files collapse to one change each to stay under it. */
export const MAX_CHANGES_PER_REVIEW = 300;

/** A deleted and a created file sharing at least this part of their lines are one rename. */
export const RENAME_SIMILARITY = 0.5;

export const MAX_NOTED_CHANGES = 20;
export const MAX_NOTED_CHARACTERS = 600;
