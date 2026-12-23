/** The lines to show, zero-based and inclusive. */
export interface FollowedLines {
  readonly start: number;
  readonly end: number;
}

/** A file one tool call read or changed, as the call named it. */
export interface FollowedFile {
  readonly rootKey: string;
  /** Relative to the root, already through `isSafeRelativeWorkspacePath`. */
  readonly path: string;
  /** The lines a read asked for. */
  readonly lines?: FollowedLines;
  /** The text a patch wrote; its place is found once the file is open. */
  readonly writtenText?: string;
}
