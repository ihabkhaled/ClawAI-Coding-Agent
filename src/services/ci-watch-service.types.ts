import type { CiChange, CiCheckReading, CiWatchEnd, CiWatchTarget } from '../core/ci-watch.types';
import type { PullRequestCheck } from '../core/pull-request.types';
import type { TimerPort } from './scheduled-task-service.types';

/** The newest pushed commit of the watched branch. */
export interface CiHead {
  readonly branch: string;
  readonly commit: string;
  /** False for a closed pull request, or one from a fork this checkout cannot push to. */
  readonly open: boolean;
}

export interface CiCheckout {
  readonly branch: string;
  readonly commit: string;
  readonly clean: boolean;
}

/** What the watch reads from GitHub and the local repository. It writes nothing. */
export interface CiWatchSource {
  head(cwd: string, target: CiWatchTarget, signal: AbortSignal): Promise<CiHead>;
  checks(cwd: string, commit: string, signal: AbortSignal): Promise<CiCheckReading>;
  logs(cwd: string, failing: readonly PullRequestCheck[], signal: AbortSignal): Promise<string>;
  checkout(cwd: string, signal: AbortSignal): Promise<CiCheckout>;
  changes(cwd: string, from: string, to: string, signal: AbortSignal): Promise<CiChange>;
}

export type CiWatchStatus =
  { readonly phase: 'waiting' } | { readonly phase: 'fixing'; readonly attempt: number };

export interface CiWatchPolicy {
  readonly firstDelayMs: number;
  readonly maxDelayMs: number;
  readonly maxEmptyPolls: number;
  readonly maxConsecutiveErrors: number;
  readonly headRetries: number;
  readonly headRetryDelayMs: number;
}

export interface CiWatchDependencies {
  readonly source: CiWatchSource;
  readonly timers: TimerPort;
  /** Runs the agent on the prompt; settles when that run has really ended. */
  readonly fix: (prompt: string, signal: AbortSignal) => Promise<void>;
  /** Whether a fix run may start now: same folder, trusted, connected. */
  readonly canFix: (cwd: string) => boolean;
  readonly status: (status: CiWatchStatus) => void;
  readonly policy?: CiWatchPolicy;
}

export interface CiWatchRequest {
  readonly cwd: string;
  readonly target: CiWatchTarget;
  readonly maxAttempts: number;
  readonly timeLimitMs: number;
}

export interface CiWatchResult {
  readonly end: CiWatchEnd;
  readonly attempts: number;
  /** The commit the result is about; absent when none was ever read. */
  readonly commit?: string;
  /** For the log only: the error behind `errored`. */
  readonly error?: unknown;
}

/** One watch in progress. */
export interface CiWatchRun {
  readonly request: CiWatchRequest;
  readonly signal: AbortSignal;
  attempts: number;
  head: CiHead | undefined;
  signature: string | undefined;
}
