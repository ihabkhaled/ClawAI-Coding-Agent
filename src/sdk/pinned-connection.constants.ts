/**
 * A TLS option a client never uses. It only gives pinned requests their own
 * connection pool key: the editor swaps in a shared keep-alive agent, which
 * would otherwise hand over a socket some other code opened, to an address
 * nobody judged.
 */
export const PINNED_POOL_KEY = 'clawai-pinned';

export const PINNED_REDIRECT_STATUSES: ReadonlySet<number> = new Set([301, 302, 303, 307, 308]);

/** Statuses a `Response` may not carry a body for. */
export const PINNED_NULL_BODY_STATUSES: ReadonlySet<number> = new Set([204, 205, 304]);

export const PINNED_WRONG_PEER_MESSAGE =
  'The connection was refused: it did not go to an approved address.';
