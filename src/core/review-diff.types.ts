/** A diff that is safe to hand to reviewers, and how much of it was held back. */
export interface ReviewableDiff {
  readonly diff: string;
  /** Files left out: a credential-shaped name, or a name that could not be read. */
  readonly withheldFiles: number;
}
