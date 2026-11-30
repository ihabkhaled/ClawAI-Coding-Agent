/** What one attempt came to; it decides when the next one happens. */
export type PresenceBeat =
  | { readonly kind: 'sent' }
  /** Another window reports this account's presence; look again later. */
  | { readonly kind: 'held'; readonly retryInMs: number }
  | { readonly kind: 'failed'; readonly retryAfterMs?: number | undefined }
  /** The server has no heartbeat route. */
  | { readonly kind: 'unsupported' }
  /** The session is gone: the heartbeat ends until a new one is started. */
  | { readonly kind: 'ended' };

export type PresenceAttempt = (signal: AbortSignal) => Promise<PresenceBeat>;
