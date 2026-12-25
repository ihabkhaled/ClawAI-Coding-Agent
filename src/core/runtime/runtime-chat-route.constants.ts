/** The backend's `prompt` limit on a run start (`RUNTIME_V2_PROMPT_BYTES` in chat-service). */
export const RUNTIME_START_PROMPT_BYTES = 32_768;

/**
 * Room for what the run start puts in front of the request after this check:
 * the workspace-instructions summary (3,000 characters) and the project notes
 * (4,000 characters), each up to 3 bytes a character, and the note a fallback
 * model gets. A longer request keeps the older path, which has no such limit.
 */
export const RUNTIME_START_PROMPT_RESERVE_BYTES = 22_528;

/**
 * The longest composed request on a server that names `longPrompt`: the limit of
 * an ordinary chat message (`MESSAGE_CONTENT_MAX_CHARS` in chat-service). The
 * server's own ceiling leaves room for what the run start adds on top.
 */
// invariant(protocol): the server refuses a longer value, so it is not a user's choice.
export const RUNTIME_START_LONG_PROMPT_CHARACTERS = 100_000;

/** The backend's `clientIntent` limit on a run start (`RUNTIME_V2_CLIENT_INTENT_MAX`). */
// invariant(protocol): the server refuses a longer value, so it is not a user's choice.
export const RUNTIME_START_CLIENT_INTENT_CHARACTERS = 20_000;

/**
 * The first ClawAI release whose run start takes `workspaceContext`,
 * `routingMode`, `clientIntent` and `readOnly` and names them in `startFields`
 * (commit 5657739b01, released as v1.332.9).
 */
// invariant(protocol): a fact about released servers, not a choice.
export const RUNTIME_START_MINIMUM_SERVER_VERSION = '1.332.9';

/**
 * THE FLIP (1.153.0): whether the newer engine is used where the user chose
 * nothing. `false`, together with the default of `clawAI.chat.useRuntimeV2` in
 * package.json, gives back the older engine. The setting stays for one release.
 */
// invariant(protocol): which engine a release starts with, not a number anyone tunes.
export const RUNTIME_ENGINE_ON_BY_DEFAULT = true as boolean;
