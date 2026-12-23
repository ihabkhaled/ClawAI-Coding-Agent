export type PullRequestDiffLineKind = 'added' | 'context' | 'removed';

export interface PullRequestDiffLine {
  readonly kind: PullRequestDiffLineKind;
  /** The line's number in the new version of the file; undefined for a removed line. */
  readonly line: number | undefined;
  readonly text: string;
}

export interface PullRequestDiffFile {
  readonly path: string;
  readonly hunks: readonly (readonly PullRequestDiffLine[])[];
}

export interface PullRequestDiff {
  readonly files: readonly PullRequestDiffFile[];
  /** Parts whose shape did not add up, so no line number in them can be trusted. */
  readonly unreadable: number;
}

/** A diff as a reviewer is shown it, and exactly which lines that was. */
export interface RenderedPullRequestDiff {
  readonly text: string;
  /** For each file, the shown text of each line of the new version. */
  readonly lines: ReadonlyMap<string, ReadonlyMap<number, string>>;
  /** Files that were left out, wholly or partly: too large, or credential-shaped. */
  readonly omitted: readonly string[];
}

/** A hunk being read: what its header promised, minus what has been seen. */
export interface OpenDiffHunk {
  nextLine: number;
  oldLeft: number;
  newLeft: number;
  readonly lines: PullRequestDiffLine[];
}
