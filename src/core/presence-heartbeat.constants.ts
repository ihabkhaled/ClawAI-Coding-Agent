/** Marks the signed-in person online; the body is empty (`204`). */
export const PRESENCE_HEARTBEAT_PATH = '/users/me/heartbeat';

/** The web app pings this often; the server writes at most once a minute. */
export const PRESENCE_INTERVAL_MS = 60_000;

/** The longest wait between attempts while the server fails or does not know the route. */
export const PRESENCE_MAX_BACKOFF_MS = 15 * 60_000;

export const PRESENCE_MIN_DELAY_MS = 5_000;

export const PRESENCE_REQUEST_TIMEOUT_MS = 10_000;

/** Another window's beat counts for this window until it is this much overdue. */
export const PRESENCE_FOLLOWER_GRACE_MS = 10_000;

/** Spreads followers out, so a takeover is not every window at once. */
export const PRESENCE_FOLLOWER_JITTER_MS = 5_000;

/** The session is over: nothing is sent until a new sign-in. */
export const PRESENCE_SESSION_ENDED_STATUS = 401;

/** A server older than the heartbeat route. */
export const PRESENCE_UNSUPPORTED_STATUSES: readonly number[] = [404, 405, 501];
