import type { PullRequestCheckSummary } from './pull-request.types';

/** What the person asked to have watched. */
export type CiWatchTarget =
  | { readonly kind: 'pull-request'; readonly number: number }
  | { readonly kind: 'branch'; readonly branch: string };

/** The checks reported for one exact commit. */
export interface CiCheckReading {
  readonly summary: PullRequestCheckSummary;
  /** Checks that really succeeded: a skipped one proves nothing. */
  readonly passed: number;
}

export type CiVerdict = 'none' | 'pending' | 'passed' | 'failed';

/** What a fix run's commits did to the repository. */
export interface CiChange {
  readonly paths: readonly string[];
  readonly deletedPaths: readonly string[];
  readonly addedLines: readonly string[];
  readonly removedLines: readonly string[];
}

/** Why a watch ended. Only `passed` is a success. */
export type CiWatchEnd =
  | 'passed'
  | 'stopped'
  | 'time-limit'
  | 'attempt-limit'
  | 'same-failure'
  | 'no-checks'
  | 'no-new-commit'
  | 'head-moved'
  | 'not-checked-out'
  | 'uncommitted-changes'
  | 'guard-changed'
  | 'not-ready'
  | 'not-open'
  | 'errored';
