export const DEBUG_MODE_RECORD_KEY = 'clawAI.debugMode.record';

// invariant(memory): bytes read of one file while looking for temporary lines.
export const DEBUG_SCAN_FILE_BYTES = 8 * 1_024 * 1_024;

// invariant(protocol): the longest file an edit plan can carry, in characters.
export const DEBUG_REMOVE_FILE_CHARACTERS = 1_000_000;

// invariant(protocol): the most files one edit plan can carry.
export const DEBUG_REMOVE_FILES_PER_PLAN = 50;

// invariant(memory): files looked at in one search; past it the search says it is not complete.
export const DEBUG_SCAN_FILE_LIMIT = 50_000;

export const DEBUG_SCAN_PARALLEL = 32;

/** Files older than the session cannot hold its tag; the margin covers a remote clock that is off. */
export const DEBUG_SCAN_CLOCK_MARGIN_MS = 60 * 60 * 1_000;

/** Installed packages, built output and logs. A file the agent edited itself is checked anyway. */
export const DEBUG_SCAN_EXCLUDE =
  '{**/node_modules/**,**/.git/**,**/dist/**,**/build/**,**/out/**,**/target/**,**/coverage/**,**/.next/**,**/.venv/**,**/__pycache__/**,**/*.log}';

export const DEBUG_DESCRIPTION_LIMIT = 4_000;
