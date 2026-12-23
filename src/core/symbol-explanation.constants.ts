/** How much of each kind of place is read and sent. */
export const SYMBOL_MAX_DEFINITIONS = 3;
export const SYMBOL_MAX_CALLERS = 12;
export const SYMBOL_MAX_USES = 12;
/** Places tried per place kept, so a list of unreadable files ends. */
export const SYMBOL_TRIES_PER_PLACE = 4;
export const SYMBOL_DEFINITION_LINES = 60;
export const SYMBOL_DEFINITION_CHARACTERS = 10_000;
/** Lines shown on each side of a caller or a use. */
export const SYMBOL_USE_LINES = 4;
export const SYMBOL_USE_CHARACTERS = 1_500;
/** Lines on each side of the cursor when no language service answers and nothing is selected. */
export const SYMBOL_CURSOR_LINES = 40;
/** A language service that has not answered by now counts as one with no answer. */
export const SYMBOL_PROVIDER_TIMEOUT_MS = 15_000;
export const SYMBOL_MAX_NAME_CHARACTERS = 200;
export const SYMBOL_MAX_ANSWER_CHARACTERS = 100_000;
export const SYMBOL_MAX_CLAIMS = 40;
export const SYMBOL_CLAIM_CHARACTERS = 1_000;
export const SYMBOL_CACHE_ENTRIES = 20;
export const SYMBOL_TOPICS = ['purpose', 'usage', 'watch'] as const;
