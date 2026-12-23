/** Files one piece of output may offer; each may cost a look at the disk. */
export const MAX_FAILURE_LOCATIONS = 20;

/** A longer word is a minified line or a data blob, not a file name. */
export const MAX_LOCATION_TOKEN_CHARS = 500;

/** How much of a command's output is searched and sent: the end, where runners print failures. */
export const FAILURE_OUTPUT_TAIL_CHARS = 3_500;
