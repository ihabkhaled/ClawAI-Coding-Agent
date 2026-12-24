/**
 * Where the pair Fast mode replaced is kept.
 *
 * Workspace state rather than a setting: it is not something to configure,
 * it is what the toggle has to put back, and a user editing it by hand would
 * only be able to break the undo.
 */
export const FAST_MODE_MEMORY_KEY = 'clawAI.fastMode.previous';
