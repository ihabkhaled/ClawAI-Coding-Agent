export const FILE_CREATION_EXPORT_PATH = '/file-generations/export';
export const FILE_CREATION_JOB_PATH = '/file-generations';

/** The first wait, and how it grows: a small file is ready in a second or two. */
export const FILE_CREATION_POLL_FIRST_MS = 1_000;
export const FILE_CREATION_POLL_GROWTH = 1.5;
export const FILE_CREATION_POLL_MAX_MS = 5_000;

/** After this the wait ends, whatever the server says. */
export const FILE_CREATION_WAIT_MS = 6 * 60 * 1_000;

/** Status reads that may fail in a row before the wait ends. */
export const FILE_CREATION_MAX_READ_FAILURES = 3;

export const FILE_CREATION_DOWNLOAD_TIMEOUT_MS = 120_000;

export const FILE_CREATION_FAILED_STATUSES: ReadonlySet<string> = new Set([
  'FAILED',
  'TIMED_OUT',
  'CANCELLED',
]);

/** A server without the route answers one of these. */
export const FILE_CREATION_ROUTE_MISSING: ReadonlySet<number> = new Set([404, 405, 501]);
