export const NEXT_PROMPT_EXTRA_ID = 'next-prompt';

/** The user setting, without the `clawAI.` prefix. Off by default: it spends the allowance. */
export const NEXT_PROMPT_SETTING = 'suggestNextPrompt';

/** Suggestions one day may ask for (the setting's default); each one is a model question on the plan. */
export const NEXT_PROMPT_DAILY_DEFAULT = 50;
export const NEXT_PROMPT_DAILY_SETTING = 'suggestNextPrompt.maxPerDay';
export const NEXT_PROMPT_USAGE_KEY = 'clawAI.suggestNextPrompt.usage';

export const NEXT_PROMPT_MAX_CHARACTERS = 200;

/** What the model answers when nothing useful comes next. */
export const NEXT_PROMPT_NONE = 'NONE';

export const NEXT_PROMPT_READ_MESSAGES = 20;
export const NEXT_PROMPT_REQUEST_CHARACTERS = 2_000;
export const NEXT_PROMPT_ANSWER_CHARACTERS = 4_000;

/** Queued work starts within this time of the last answer, and then nothing is suggested. */
export const NEXT_PROMPT_SETTLE_MS = 750;

/** A suggestion later than this is no longer about what the user is doing. */
export const NEXT_PROMPT_TIMEOUT_MS = 30_000;

/** After a plan or credit refusal, nothing is asked for this long. */
export const NEXT_PROMPT_REFUSAL_PAUSE_MS = 3_600_000;
