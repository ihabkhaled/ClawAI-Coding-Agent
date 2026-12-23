/** The backend's `prompt` limit on a run start (`RUNTIME_V2_PROMPT_BYTES` in chat-service). */
export const RUNTIME_START_PROMPT_BYTES = 32_768;

/**
 * Room for what the run start puts in front of the request after this check:
 * the workspace-instructions summary (3,000 characters) and the project notes
 * (4,000 characters), each up to 3 bytes a character, and the note a fallback
 * model gets. A longer request keeps the older path, which has no such limit.
 */
export const RUNTIME_START_PROMPT_RESERVE_BYTES = 22_528;
