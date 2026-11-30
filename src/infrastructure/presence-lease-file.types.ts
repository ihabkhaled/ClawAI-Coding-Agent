export type PresenceClaim =
  { readonly claimed: true } | { readonly claimed: false; readonly retryInMs: number };

export interface PresenceLeaseOptions {
  /** This window; a fresh id by default. */
  readonly owner?: string;
  readonly now?: () => number;
  readonly random?: () => number;
}
