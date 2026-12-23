import type { RunBudget } from '../core/runtime/runtime-tool-contracts';

/** Long enough for a clean dependency install; the user can also stop the run. */
export const WORKTREE_SETUP_TIMEOUT_MS = 1_200_000;
export const WORKTREE_SETUP_OUTPUT_BYTES = 8_192;
/** The end of the output, where a failing command says why. Shown in a notification. */
export const WORKTREE_SETUP_DETAIL_CHARACTERS = 300;

/** One command, and time for the person to answer its approval. */
export const WORKTREE_SETUP_BUDGET: RunBudget = {
  maxModelTurns: 1,
  maxToolCalls: 1,
  maxToolRounds: 1,
  maxRepairAttempts: 0,
  maxRuntimeMs: 7_200_000,
  maxOutputBytes: 1_048_576,
  maxToolResultBytes: 1_048_576,
};
