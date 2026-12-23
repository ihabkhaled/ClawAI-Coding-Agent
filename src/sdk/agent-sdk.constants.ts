/**
 * What a run uses when the caller says nothing.
 *
 * Every one of these is a decision, so they are named rather than scattered as
 * inline fallbacks where a reader would have to find them. The budget in
 * particular is a promise about cost: a caller who never sets one should still
 * get a run that ends.
 */
export const AGENT_SDK_DEFAULTS = {
  // ClawAI Cloud since 1.119.0 (owner decision 2026-11-28, same as the editor's default);
  // developers pass --backend-url / CLAW_BACKEND_URL for a local stack. The live test lanes
  // keep their own local default (CLAW_LIVE_BACKEND_URL).
  backendUrl: 'https://claw-ai.co/api/v1',
  // Ollama's connector rather than a metered provider. A default that needs a
  // paid balance turns "run the check" into "top up an account first", and the
  // lane that proves the agent codes should not be the one nobody can run.
  provider: 'OLLAMA',
  model: 'kimi-k3',
  title: 'Agent run',
  deadlineMs: 300_000,
  budget: {
    maxModelTurns: 20,
    maxToolCalls: 40,
    maxToolRounds: 20,
    maxRepairAttempts: 1,
    maxRuntimeMs: 300_000,
    maxOutputBytes: 1_048_576,
    maxToolResultBytes: 262_144,
  },
} as const;

/** A run's own failure text that means the model was rate limited, not that the work went wrong. */
export const RATE_LIMIT_FAILURE_PATTERN = /\b429\b|rate[\s-]?limit|too many requests/iu;

/**
 * The platform's credit-gate codes (a spent wallet or free allowance, a model
 * outside the allowance, a prompt dearer than what is left): another model can
 * still answer. Matched against an error's `code` field only, never free text,
 * so a prompt or tool output that quotes a code cannot switch the model.
 */
export const CREDIT_FAILURE_CODE_PATTERN =
  /^(?:PAYG_(?:CREDIT_EXHAUSTED|FREE_ALLOWANCE_EXHAUSTED|MODEL_NOT_IN_FREE_ALLOWANCE|PROMPT_TOO_EXPENSIVE)|PROVIDER_CREDIT_EXHAUSTED)$/u;

/**
 * The platform's codes for a model that cannot answer right now: its provider is
 * busy or down (`CLOUD_PROVIDER_UNAVAILABLE`, whose message reads "busy at its
 * provider"), answered with nothing (`CLOUD_PROVIDER_EMPTY_RESPONSE`), or no longer
 * offers it. Another model can still answer.
 */
export const PROVIDER_UNAVAILABLE_CODE_PATTERN =
  /^(?:CLOUD_PROVIDER_UNAVAILABLE|CLOUD_PROVIDER_EMPTY_RESPONSE|PROVIDER_MODEL_UNAVAILABLE)$/u;

/**
 * What the fallback model is told when it takes over a run that was cut off.
 *
 * The thread already holds every earlier message and tool result, so this asks
 * it to check the workspace rather than redo work, and to carry on with the
 * same task.
 */
export const FALLBACK_CONTINUATION_PROMPT =
  'Your previous attempt at the task below was cut off because the model was rate limited. ' +
  'Earlier messages and tool results are in this thread. Check the current state of the workspace, ' +
  'do not repeat steps that already succeeded, and carry on until the task is done.\n\nTask:\n';
