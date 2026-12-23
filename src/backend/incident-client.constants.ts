/** Routes under `/api/v1`. */
export const INCIDENT_CHALLENGE_PATH = '/incidents/challenge';
export const INCIDENT_KEYS_PATH = '/incidents/keys';
export const INCIDENT_EVENTS_PATH = '/incidents/events';
export const INCIDENT_MINE_PATH = '/incidents/mine';

/** The API prefix the signed path carries; a proxy in front of the API may add its own. */
export const INCIDENT_API_PREFIX = '/api/v1';

/** First line of each signed text, so a signature for one purpose never passes for another. */
export const INCIDENT_BATCH_DOMAIN = 'clawai-incident-batch-v1';
export const INCIDENT_REGISTER_DOMAIN = 'clawai-incident-register-v1';

export const INCIDENT_KEY_ID_HEADER = 'x-claw-incident-key-id';
export const INCIDENT_TIMESTAMP_HEADER = 'x-claw-incident-timestamp';
export const INCIDENT_NONCE_HEADER = 'x-claw-incident-nonce';
export const INCIDENT_SIGNATURE_HEADER = 'x-claw-incident-signature';

/** 24 random bytes: 32 characters, inside the server's 22 to 64. */
export const INCIDENT_NONCE_BYTES = 24;

/** A background send gives up fast; it is tried again later. */
export const INCIDENT_TIMEOUT_MS = 15_000;

/** The server's largest page, and how many are read for the "what I sent" view. */
export const INCIDENT_PAGE_SIZE = 100;
export const INCIDENT_MAX_PAGES = 10;
