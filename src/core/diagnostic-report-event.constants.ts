/** Wire contract v1 of `claw-incident-service`; its batch schema is strict, so nothing extra fits. */
export const DIAGNOSTIC_SCHEMA_VERSION = 1;

/** What the user agreed to: failures as typed fields, never a log. */
export const DIAGNOSTIC_CONSENT_CATEGORY = 'DIAGNOSTICS';

/** A report that holds frame lines. The server throws `log_tail` away under any other category. */
export const DIAGNOSTIC_LOG_TAIL_CONSENT_CATEGORY = 'DIAGNOSTICS_WITH_LOG_TAIL';

/** Raise it when the list of what is sent grows: every user is then asked again. */
export const DIAGNOSTIC_CONSENT_VERSION = 2;

/** Well under the server's ceiling of 50, so an administrator can lower that without breaking us. */
export const DIAGNOSTIC_BATCH_EVENTS = 20;

/** Reports kept on disk for one account. A new one is dropped, never waited for, when it is full. */
export const MAX_QUEUED_DIAGNOSTIC_EVENTS = 200;

/** A report nobody could deliver in this long is deleted. The server refuses events over 30 days old. */
export const DIAGNOSTIC_EVENT_MAX_AGE_MS = 14 * 24 * 60 * 60_000;

/** The largest number the wire allows for a count. */
export const MAX_DIAGNOSTIC_COUNT = 1_000;

export const DIAGNOSTIC_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/u;
export const DIAGNOSTIC_VERSION_PATTERN =
  /^\d{1,5}\.\d{1,5}\.\d{1,5}(?:[-+][0-9A-Za-z.-]{1,40})?$/u;

/** The installation id of the example shown before anything was made on this machine. */
export const EXAMPLE_INSTALLATION_ID = '00000000-0000-4000-8000-000000000000';
