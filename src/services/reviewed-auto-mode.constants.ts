export const REVIEWED_AUTO_MODE_SECTION = 'clawAI.reviewedAutoMode';
export const REVIEWED_AUTO_MODE_ENABLED = 'reviewedAutoMode.enabled';
export const REVIEWED_AUTO_MODE_DAILY_LIMIT = 'reviewedAutoMode.maxQuestionsPerDay';
/** Used when the setting is missing or invalid; the setting's own default is the same number. */
export const REVIEWED_AUTO_MODE_DAILY_DEFAULT = 200;
/** Where today's count of reviewer questions is kept. */
export const REVIEWED_AUTO_MODE_USAGE_KEY = 'clawAI.reviewedAutoMode.usage';
export const REVIEWED_AUTO_MODE_MODEL = 'reviewedAutoMode.model';

/** Which account agreed to which reviewer. Kept outside the settings, so no settings file can agree. */
export const REVIEWED_AUTO_MODE_CONFIRMED = 'clawAI.reviewedAutoMode.confirmed';

export const REVIEWED_AUTO_MODE_COMMANDS = {
  turnOn: 'clawAI.reviewedAutoMode.turnOn',
  turnOff: 'clawAI.reviewedAutoMode.turnOff',
  show: 'clawAI.reviewedAutoMode.showDecisions',
} as const;

/** The router's own choice cannot be named to the user, so it cannot be the reviewer. */
export const ROUTER_MODEL_KEY = 'AUTO';

/** Decisions kept for the list. The run journal keeps its own receipts. */
export const MAX_SHOWN_DECISIONS = 100;

export const REVIEWER_STATUS_PRIORITY = 88;
