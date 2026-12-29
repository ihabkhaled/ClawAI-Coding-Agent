import type { FileTransactionOperation } from './file-transaction';

/** How much a reader wants to see a file, most wanted first. */
export type ChangeCategory = 'source' | 'test' | 'config' | 'docs' | 'generated' | 'lock';

export interface OrderableChange {
  readonly path: string;
  /** How many lines the change touches. */
  readonly weight: number;
}

/** What one file held at one moment. */
export interface ChangeState {
  /** Equal keys mean equal content. */
  readonly key: string;
  readonly exists: boolean;
  readonly isText: boolean;
  readonly size: number;
  /** Absent for a missing file, and for one that was too large to keep. */
  readonly bytes?: Uint8Array;
}

/** One step the agent made to one file. */
export interface RecordedChange {
  /** The file's full address; the same file always has the same one. */
  readonly id: string;
  readonly rootKey: string;
  readonly path: string;
  readonly before: ChangeState;
  readonly after: ChangeState;
  /** The id this file was moved from. */
  readonly renamedFrom?: string;
}

/** An unbroken stretch of agent edits: nobody else changed the file in between. */
export interface ChangeSegment {
  readonly before: ChangeState;
  after: ChangeState;
  /** Every content the file had inside this stretch. */
  readonly keys: Set<string>;
}

export interface LedgerFile {
  readonly id: string;
  readonly rootKey: string;
  readonly path: string;
  readonly segments: ChangeSegment[];
  renamedFrom?: string;
}

/** The file as it is now, with the hash a transaction checks it against. */
export interface CurrentFile {
  readonly state: ChangeState;
  readonly hash: string | null;
}

/** One diff in the review tab. */
export interface ReviewRow extends OrderableChange {
  readonly id: string;
  readonly before: ChangeState;
  readonly after: ChangeState;
  /** The after side is what the file holds now, so the real file can be shown. */
  readonly live: boolean;
}

export type UndoRefusal = 'edited-elsewhere' | 'no-copy' | 'other-run';

/** What one undo choice takes back: a file, or both ends of a rename. */
export interface UndoUnit {
  readonly id: string;
  readonly path: string;
  readonly rootKey: string;
  readonly refusal?: UndoRefusal;
  /** Empty when refused. */
  readonly operations: readonly FileTransactionOperation[];
}

export interface ChangeReview {
  readonly rows: readonly ReviewRow[];
  /** Changed, but binary, too large or past the limit of one tab. */
  readonly unopened: readonly string[];
  /** Files somebody else edited during or after the run. */
  readonly editedElsewhere: readonly string[];
  readonly units: readonly UndoUnit[];
}
