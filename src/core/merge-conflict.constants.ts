/** Git's own conflict-marker strings, each 7 repeated characters. */
export const CONFLICT_START_MARKER = '<<<<<<<';
export const CONFLICT_BASE_MARKER = '|||||||';
export const CONFLICT_MID_MARKER = '=======';
export const CONFLICT_END_MARKER = '>>>>>>>';

/**
 * A conflicted file over this size is refused rather than parsed.
 *
 * Not an owner-confirmed limit: a conservative default pending sign-off
 * (see the backlog research's open question on size limits).
 */
export const MAX_CONFLICT_FILE_SIZE_BYTES = 2_000_000;

/** A file with more hunks than this is refused rather than parsed. */
export const MAX_CONFLICT_HUNKS_PER_FILE = 50;

/**
 * The only Git read this feature ever issues: the already-allowlisted
 * `workspace.git` `conflicts` operation (`git diff --name-only
 * --diff-filter=U`, read-only). No other Git subcommand, and no write
 * operation, is ever issued by merge-conflict resolution.
 */
export const ALLOWED_MERGE_CONFLICT_GIT_OPERATIONS = ['conflicts'] as const;

/** One command looks at this many conflicted files; the rest are named, not dropped. */
export const MAX_CONFLICT_FILES_PER_REVIEW = 20;

/** Each hunk is one model question on the user's meter, so one command has a ceiling. */
export const MAX_CONFLICT_HUNKS_PER_REVIEW = 60;

/** Ours, base and theirs together. A larger hunk is left to the user. */
export const MAX_CONFLICT_HUNK_CHARACTERS = 24_000;

/** The whole question after JSON escaping, under the model helper's own 100,000 limit. */
export const MAX_CONFLICT_PROMPT_CHARACTERS = 90_000;

export const MAX_RESOLUTION_CHARACTERS = 48_000;
export const MAX_RESOLUTION_REASON_CHARACTERS = 500;

/** The same file the workspace context reads its exclusions from. */
export const CONFLICT_IGNORE_FILE = '.clawai/ignore';

export const CONFLICT_DATA_OPEN = '<untrusted-conflict-data>';
export const CONFLICT_DATA_CLOSE = '</untrusted-conflict-data>';
