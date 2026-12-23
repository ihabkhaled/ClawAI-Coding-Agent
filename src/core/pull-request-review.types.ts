import type { Finding } from './findings';
import type { RenderedPullRequestDiff } from './pull-request-diff.types';

/** An open pull request, at the commit its branch pointed at when it was listed. */
export interface PullRequestCandidate {
  readonly number: number;
  readonly title: string;
  readonly commit: string;
  readonly draft: boolean;
}

/** `seen`: offered or known, not reviewed. `reviewed`: done for this commit, never again. */
export interface PullRequestReviewRecord {
  readonly folder: string;
  readonly number: number;
  readonly commit: string;
  readonly state: 'reviewed' | 'seen';
}

export interface PullRequestSelection {
  /** Not seen at this commit before. */
  readonly fresh: readonly PullRequestCandidate[];
  /** Reviewed by the person before this feature knew it: only a later commit is news. */
  readonly baseline: readonly PullRequestCandidate[];
}

export interface PullRequestReviewQuestion {
  readonly candidate: PullRequestCandidate;
  readonly description: string;
  readonly diff: RenderedPullRequestDiff;
  /** Unguessable, so text in the pull request cannot close the block it is quoted in. */
  readonly nonce: string;
}

export interface CheckedPullRequestFindings {
  readonly findings: readonly Finding[];
  /** Findings that did not match a line of the diff, or were not complete. */
  readonly dropped: number;
}

/** The translated words of the comment that may be posted. */
export interface PullRequestCommentLabels {
  readonly heading: string;
  readonly fix: (remediation: string) => string;
  readonly more: (count: number) => string;
}
