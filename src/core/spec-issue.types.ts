/** One row of the issue picker. */
export interface SpecIssueRow {
  readonly number: number;
  readonly title: string;
  readonly author: string;
}

/** An issue as it is shown to the user and quoted to the model: the same text for both. */
export interface SpecIssue extends SpecIssueRow {
  readonly text: string;
  /** GitHub has more than what is quoted here. */
  readonly cut: boolean;
}

export type SpecIssueResult<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly detail: string };

/** The lengths at which the GitHub reader stops, so a full one may be a cut one. */
export interface SpecIssueLimits {
  readonly body: number;
  readonly comment: number;
  readonly comments: number;
}
