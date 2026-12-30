/** The id shared by the panel part, its script and the host handler. */
export const ANSWER_ATTACHMENTS_EXTRA_ID = 'answer-attachments';

/** How many of the newest messages are read for their sources and files. */
export const ANSWER_ATTACHMENTS_MESSAGES = 100;

// invariant(safety): a stored answer cannot make the panel draw an unbounded list.
export const ANSWER_ATTACHMENTS_MAX_SOURCES = 40;
export const ANSWER_ATTACHMENTS_MAX_FILES = 12;
export const ANSWER_ATTACHMENTS_TITLE_MAX_CHARS = 200;
