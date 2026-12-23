import type { Finding } from '../core/findings';
import type {
  PullRequestCandidate,
  PullRequestReviewRecord,
} from '../core/pull-request-review.types';
import type { GhRunner } from '../sdk/pr-tool.types';
import type { ModelHelper } from './feature-host.types';
import type { TimerPort } from './scheduled-task-service.types';

/** The one folder that is watched: its key in the records, and where `gh` runs. */
export interface PullRequestReviewWorkspace {
  readonly key: string;
  readonly path: string;
}

export interface PullRequestReviewSettings {
  readonly enabled: boolean;
  readonly autoStart: boolean;
  readonly intervalMs: number;
}

export type PullRequestReviewRefusal =
  | 'already-reviewed'
  | 'busy'
  | 'changed'
  | 'failed'
  | 'nothing-readable'
  | 'stopped'
  | 'unreadable-answer';

export type PullRequestReviewOutcome =
  | {
      readonly reviewed: true;
      readonly candidate: PullRequestCandidate;
      readonly workspace: PullRequestReviewWorkspace;
      readonly findings: readonly Finding[];
      readonly dropped: number;
      /** Files, or parts of files, the reviewer was not shown. */
      readonly omitted: number;
    }
  | {
      readonly reviewed: false;
      readonly candidate: PullRequestCandidate;
      readonly reason: PullRequestReviewRefusal;
    };

export interface PullRequestReviewDependencies {
  /** Undefined while there is nothing to watch: no folder, not trusted, or signed out. */
  readonly workspace: () => PullRequestReviewWorkspace | undefined;
  readonly settings: () => PullRequestReviewSettings;
  /** Changes when the account or the workspace does; a review never outlives it. */
  readonly epoch: () => string;
  readonly gh: GhRunner;
  /** The user's own lists of files that must never be sent (`clawAI.exclude`, `.clawai/ignore`). */
  readonly isExcluded: (workspace: PullRequestReviewWorkspace) => (path: string) => boolean;
  readonly models: ModelHelper;
  readonly findings: {
    record(findings: readonly Finding[]): unknown;
    discard(findings: readonly Finding[]): void;
  };
  readonly records: {
    read(): unknown;
    write(records: readonly PullRequestReviewRecord[]): PromiseLike<void>;
  };
  /**
   * Today's allowance of reviews that start by themselves, kept across reloads.
   * Absent means the old in-memory count of one session.
   */
  readonly automaticAllowance?: { take(): boolean };
  readonly timers: TimerPort;
  readonly nonce: () => string;
  readonly log: (message: string) => void;
  readonly notify: {
    offer(candidates: readonly PullRequestCandidate[]): void;
    finished(outcome: PullRequestReviewOutcome): void;
    /** The watch gave up after repeated failures. */
    stopped(): void;
  };
}
