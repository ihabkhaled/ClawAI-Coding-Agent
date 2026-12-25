/**
 * What the reviewer left of each file they changed or refused, keyed by
 * `rootKey\0path`: the content to write, or null to leave the file alone.
 */
export type ReviewedContents = ReadonlyMap<string, string | null>;

/** One file of a prepared write: its text now, and the text it would get. */
export interface PreparedContent {
  readonly operation: { readonly path: string };
  readonly before: { readonly text?: string };
  readonly afterText?: string;
}

/** Hands the executor the reviewer's decision for one call, once. */
export interface ReviewedChangeSource {
  take(invocationId: string): ReviewedContents | undefined;
  /** Throws when a write breaks a limit the user set in their request. */
  assertWithinRequest?(runId: string, prepared: readonly PreparedContent[]): void;
}
