/**
 * The longest question one helper call may carry, in characters.
 *
 * The backend refuses a longer message outright, so a longer one is refused
 * here with a clear reason instead. It is never cut silently: an answer about
 * half of what was asked looks exactly like an answer about all of it.
 */
export const MODEL_HELPER_PROMPT_LIMIT = 100_000;

/** A helper question that has not finished by now is stopped, on the server too. */
export const MODEL_HELPER_TIMEOUT_MS = 300_000;

/** The model key that means "let the router choose", as the pickers write it. */
export const MODEL_HELPER_AUTO_KEY = 'AUTO';
