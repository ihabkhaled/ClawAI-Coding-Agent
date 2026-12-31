/** Above this an attachment goes up in pieces, so one dropped connection costs one piece. */
export const CHUNKED_UPLOAD_THRESHOLD_BYTES = 4 * 1024 * 1024;

/** Base64 characters per piece: a multiple of 4, so every piece is 3 MiB of whole bytes. */
export const CHUNKED_UPLOAD_CHUNK_CHARS = 4 * 1024 * 1024;

export const CHUNKED_UPLOAD_ATTEMPTS = 4;
export const CHUNKED_UPLOAD_RETRY_BASE_MS = 500;
/** The longest a rate-limited chunk waits when the server names a delay. */
export const CHUNKED_UPLOAD_RETRY_AFTER_CAP_MS = 30_000;

/** Completing assembles and virus-scans the whole file, which outlasts an ordinary request. */
export const CHUNKED_UPLOAD_COMPLETE_TIMEOUT_MS = 180_000;

/** How long a person waits for the answer of a request that creates a file or a session. */
export const UPLOAD_ANSWER_WAIT_MS = CHUNKED_UPLOAD_COMPLETE_TIMEOUT_MS;
/** The request itself stays open longer, so a late id is still heard and can be removed. */
export const UPLOAD_LATE_ANSWER_TIMEOUT_MS = 600_000;
