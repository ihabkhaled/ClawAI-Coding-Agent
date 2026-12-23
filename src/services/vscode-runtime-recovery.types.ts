import type { DurableRunJournal } from '../core/durable-run-journal';

/** The two transport calls that end a run nobody follows any more. */
export interface OrphanRunTransport {
  cancel(runId: string): Promise<void>;
  release(runId: string): Promise<void>;
}

export interface OrphanRun {
  readonly journal: DurableRunJournal;
  /** The journal ends in the middle of a tool call. */
  readonly interrupted: boolean;
  /** Why recovery refused the run; `account` means another account is signed in. */
  readonly reasons: readonly string[];
}

export interface RecoveryLogger {
  warn(message: string, details?: unknown): void;
}
