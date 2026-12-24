/**
 * Directories the workspace scan must never walk into.
 *
 * The intelligence index calls `vscode.workspace.findFiles` with this as its
 * exclude glob. The list used to cover the usual build and dependency output —
 * `.git`, `node_modules`, `vendor`, `target`, `dist`, `build`, `.next`,
 * `coverage` — which is right until a repository keeps git worktrees inside
 * itself.
 *
 * This one does. `.worktrees/` holds a full checkout per in-flight branch, and
 * on the machine where this was found it contained **2,042,172 files**. The
 * scan walked all of them, so every run stalled at "Reading workspace" and
 * never reached its first model turn. The directory is listed in `.gitignore`,
 * but `findFiles` does not consult `.gitignore` — the exclude glob is the only
 * thing that stops it, so the entry has to be here.
 *
 * The rest are the same class of mistake waiting to happen: caches and
 * artifacts that are large, uninteresting to the model, and cheap to skip.
 */
export const WORKSPACE_SCAN_EXCLUDED_DIRECTORIES: readonly string[] = [
  '.git',
  '.worktrees',
  'node_modules',
  'vendor',
  'target',
  'dist',
  'build',
  '.next',
  'coverage',
  '.turbo',
  '.cache',
  '.venv',
  '__pycache__',
];

export const WORKSPACE_SCAN_EXCLUDE_GLOB = `**/{${WORKSPACE_SCAN_EXCLUDED_DIRECTORIES.join(',')}}/**`;

/**
 * Upper bound on files returned by a single workspace scan.
 *
 * Kept as a second line of defence: even with the exclusions above, a
 * repository can be larger than the index is useful for, and a scan that
 * returns everything is a scan that finishes too late to matter.
 */
export const WORKSPACE_SCAN_MAX_RESULTS = 50_000;

/**
 * How many files a single `workspace.files search` may open.
 *
 * This used to be the same number as the result cap, because one `maxResults`
 * argument was passed to `findFiles` and then used again to slice the matches.
 * A result cap of 100 therefore meant a *candidate* cap of 100: a search of
 * this repository read 100 of its 8,059 files, about one percent, and reported
 * nothing found. That reads to a model exactly like proof of absence, and the
 * model moves on. Nothing in the output said only a hundred files were opened.
 *
 * The two limits answer different questions — how much work the search may do,
 * and how much of it the model is shown — so they are two numbers now. The
 * output carries `scannedFiles` so a saturated scan is visible rather than
 * inferred.
 */
export const WORKSPACE_SEARCH_MAX_CANDIDATE_FILES = 5_000;

/**
 * Total decoded bytes one search may read before it stops and says so.
 *
 * The candidate cap alone is not a cost bound: five thousand large files is a
 * stalled run. Whichever limit is reached first ends the scan, and either way
 * the result reports truncation instead of implying the workspace was covered.
 */
export const WORKSPACE_SEARCH_MAX_SCANNED_BYTES = 32 * 1024 * 1024;

/**
 * How long one glob or search may take before it answers with what it has.
 *
 * Well under the tool time limit: a partial answer that says so lets the model narrow the next call, while a search
 * that runs into the limit answers nothing and looks like a stuck run.
 */
export const WORKSPACE_SCAN_TIME_LIMIT_MS = 20_000;

/** Files a search reads at the same time. One at a time, a slow disk turned 5,000 files into ten minutes. */
export const WORKSPACE_SEARCH_READ_CONCURRENCY = 24;

/** The message when a listing runs out of time; the number is the user's own limit. */
export function workspaceScanTooSlowMessage(seconds: number): string {
  return `Listing the workspace files took more than ${String(seconds)} seconds and was stopped. Pass path with one folder, or a narrower pattern.`;
}

/** The note when a search runs out of time; the number is the user's own limit. */
export function workspaceSearchPartialNote(seconds: number): string {
  return `Stopped after ${String(seconds)} seconds, so only part of the files was searched. Pass path with one folder, or fileTypes, to cover the rest.`;
}

// The defaults, kept for callers that have no user limit. The table in core/tool-limits owns the numbers.
export const WORKSPACE_SCAN_TOO_SLOW_MESSAGE = workspaceScanTooSlowMessage(
  WORKSPACE_SCAN_TIME_LIMIT_MS / 1_000,
);

export const WORKSPACE_SEARCH_PARTIAL_NOTE = workspaceSearchPartialNote(
  WORKSPACE_SCAN_TIME_LIMIT_MS / 1_000,
);
