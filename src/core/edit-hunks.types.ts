/** One contiguous changed block between two texts. Every line keeps its own terminator. */
export interface EditHunk {
  /** Zero-based index of the first replaced line in the original text. */
  readonly beforeStart: number;
  readonly beforeLines: readonly string[];
  readonly afterLines: readonly string[];
}

export type ReviewChangeKind = 'create' | 'delete' | 'edit' | 'rename';

/** One file as it stands and as it is proposed; `null` means the file does not exist. */
export interface ReviewFile {
  readonly path: string;
  readonly rootKey?: string;
  readonly before: string | null;
  readonly after: string | null;
}

/** One thing the reviewer keeps or rejects on its own. */
export interface ReviewChange {
  readonly id: string;
  readonly kind: ReviewChangeKind;
  /** Positions in the reviewed file list. A rename owns both its deletion and its creation. */
  readonly fileIndexes: readonly number[];
  readonly path: string;
  readonly rootKey?: string;
  readonly previousPath?: string;
  readonly hunk: EditHunk;
}

/** A file that is still written after the decisions, with exactly what is written. */
export interface SettledFile {
  readonly index: number;
  readonly content: string | null;
}
