/** Which conflict-marker section a parsed line currently belongs to. */
export type ConflictMarkerSection = 'ours' | 'base' | 'theirs';

/**
 * One `<<<<<<<` … `>>>>>>>` region in a conflicted file.
 *
 * `base` is present only for a diff3-style hunk (one with a `|||||||`
 * section); a plain two-way conflict has none.
 */
export interface ConflictHunk {
  /** Stable within one parse: `${filePath}#${startLine}`. */
  readonly id: string;
  readonly filePath: string;
  /** 1-based line number of the `<<<<<<<` marker. */
  readonly startLine: number;
  /** 1-based line number of the `>>>>>>>` marker. */
  readonly endLine: number;
  /** Text after `<<<<<<<` on the start marker's line (often a ref name). */
  readonly oursLabel: string;
  /** Text after `>>>>>>>` on the end marker's line. */
  readonly theirsLabel: string;
  readonly ours: string;
  readonly base?: string;
  readonly theirs: string;
}

/** A conflicted file that parsed cleanly, with every hunk found inside it. */
export interface ConflictFileState {
  readonly filePath: string;
  readonly hunks: readonly ConflictHunk[];
}

/** Why a parsed hunk is kept away from the model. */
export type ConflictHunkRefusal = 'too-large' | 'sensitive' | 'hidden-text';

/** Why a file's conflict markers could not be turned into hunks. */
export type ConflictParseFailureReason =
  | 'binary'
  | 'too-large'
  | 'unterminated-marker'
  | 'nested-marker'
  | 'orphan-marker'
  | 'no-conflicts';

export interface ConflictParseFailure {
  readonly ok: false;
  readonly filePath: string;
  readonly reason: ConflictParseFailureReason;
  /** 1-based line number, when the reason points at one. */
  readonly line?: number;
}

export interface ConflictParseSuccess {
  readonly ok: true;
  readonly file: ConflictFileState;
}

export type ConflictParseResult = ConflictParseSuccess | ConflictParseFailure;

export type ConflictResolutionConfidence = 'low' | 'medium' | 'high';

/** One hunk's resolution, proposed for the user's own review before anything is written. */
export interface ConflictProposal {
  readonly hunkId: string;
  readonly resolvedText: string;
  readonly reason: string;
  readonly confidence: ConflictResolutionConfidence;
}
