/** The one code every ClawAI service answers while an account still has to change its password. */
export const PASSWORD_CHANGE_REQUIRED_CODE = 'PASSWORD_CHANGE_REQUIRED';

/** It arrives as 403, not 401: the session is good, so nothing signs the user out for it. */
export const PASSWORD_CHANGE_STATUS = 403;

/** The web app's own page for the change. The extension never sees either password. */
export const PASSWORD_CHANGE_PATH = '/settings/change-password';

/** How many `cause` wrappers are searched for the refusal. */
export const PASSWORD_CHANGE_CAUSE_DEPTH = 4;
