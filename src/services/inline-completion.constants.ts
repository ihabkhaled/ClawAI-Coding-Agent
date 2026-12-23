/** How long typing must rest before a request is considered. */
export const INLINE_DEBOUNCE_MS = 600;
/** A suggestion later than this is no longer about what the user is typing. */
export const INLINE_ANSWER_TIMEOUT_MS = 30_000;

export const INLINE_MODEL_STATE_KEY = 'clawAI.inlineCompletion.modelKey';
export const INLINE_USAGE_STATE_KEY = 'clawAI.inlineCompletion.usage';

export const INLINE_SELECT_MODEL_COMMAND = 'clawAI.inlineCompletion.selectModel';
export const INLINE_TOGGLE_COMMAND = 'clawAI.inlineCompletion.togglePause';
