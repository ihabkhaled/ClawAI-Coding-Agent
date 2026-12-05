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

export const DEFAULT_RESOLUTION_CONFIDENCE = 'low';
