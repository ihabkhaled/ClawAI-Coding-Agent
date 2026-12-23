// invariant(memory): a larger file is neither opened in the background, checked nor formatted.
export const MAX_QUIET_DOCUMENT_BYTES = 1_048_576;

// invariant(responsiveness): problems count as settled after this long without a new report.
export const PROBLEMS_QUIET_MS = 600;

// invariant(memory): errors read from one file.
export const MAX_READ_PROBLEMS = 500;

// invariant(responsiveness): a kind of file nothing reports on is waited for this often, then no more.
export const MAX_SILENT_WAITS = 2;

// invariant(responsiveness): a slower formatter is skipped for that file.
export const FORMAT_TIMEOUT_MS = 3_000;

// invariant(safety): more edits than this for one file is not a formatting.
export const MAX_FORMAT_EDITS = 10_000;
