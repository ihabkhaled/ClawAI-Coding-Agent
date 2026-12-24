// invariant(safety): one workspace.files call may change at most this many files.
// The whole call is previewed, hashed and kept in memory so it can be rolled back,
// so an unbounded batch would hold an unbounded part of the workspace at once.
export const MAX_FILES_PER_TRANSACTION = 20;
