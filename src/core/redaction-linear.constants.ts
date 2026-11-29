export const PRIVATE_KEY_BEGIN_PATTERN = /-----BEGIN [A-Z ]*PRIVATE KEY-----/gu;
export const PRIVATE_KEY_END_PATTERN = /-----END [A-Z ]*PRIVATE KEY-----/gu;

/**
 * From the first `eyJ` that starts a word to the end of its dotted run. Every
 * part of it is optional, so it never backtracks.
 */
export const WEB_TOKEN_RUN_PATTERN = /\beyJ[A-Za-z0-9_-]*(?:\.[A-Za-z0-9_-]*)*/gu;
/** Where a token may start inside one dot-separated part. */
export const WEB_TOKEN_START_PATTERN = /\beyJ/u;
export const WEB_TOKEN_PARTS = 3;
/** A first part is `eyJ` and at least this many more characters, as are the other two. */
export const WEB_TOKEN_MIN_CHARACTERS = 5;

/** The commit scan blocks a signed token: longer parts, and a payload that is JSON too. */
export const SIGNED_TOKEN_MIN_CHARACTERS = 8;

export const REDACTED = '[REDACTED]';
