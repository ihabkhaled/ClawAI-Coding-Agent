/** The newest messages read from the server for one excerpt. */
export const EXCERPT_READ_MESSAGES = 40;

export const EXCERPT_MAX_MESSAGES = 12;

/** The whole excerpt; far below what one question may carry. */
export const EXCERPT_MAX_CHARACTERS = 16_000;

/** One long answer must not push every other message out. */
export const EXCERPT_MAX_MESSAGE_CHARACTERS = 4_000;

export const EXCERPT_CUT_MARK = '\n[… shortened …]\n';

/** Written around quoted conversation text; the text itself cannot contain `<`. */
export const CONVERSATION_DATA_OPEN = '<conversation-data>';
export const CONVERSATION_DATA_CLOSE = '</conversation-data>';
