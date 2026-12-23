/** Which change the message is about: what is staged, or everything not staged yet. */
export type CommitChangeScope = 'staged' | 'working-tree';

/** What Git said about one repository, before anything is filtered. */
export interface CommitChange {
  readonly diff: string;
  /** `git status --porcelain=v2`; empty for the staged scope, where every file is in the diff. */
  readonly status: string;
  /** Git printed more than the reader keeps. */
  readonly truncated: boolean;
  /** Subjects of the last commits, newest first. */
  readonly subjects: readonly string[];
  /** The committed commitlint configuration as text; it is never run. */
  readonly rules?: string;
}

export interface CommitPromptInput {
  readonly change: CommitChange;
  /** What the user already typed in the message box. */
  readonly hint: string;
  /** Whether the user keeps this repository-relative path out of model context. */
  readonly isExcluded: (path: string) => boolean;
}

/** How much of the change the model was given. */
export interface CommitChangeCoverage {
  /** Files whose whole change was read. */
  readonly readFiles: number;
  readonly totalFiles: number;
  /** The change was too large to read whole, so `totalFiles` is not the real total. */
  readonly truncated: boolean;
}

export type CommitPromptRefusal = 'secret' | 'nothing-readable';

export type CommitPromptResult =
  | { readonly ok: true; readonly prompt: string; readonly coverage: CommitChangeCoverage }
  | { readonly ok: false; readonly reason: CommitPromptRefusal };

export interface BoundedSections {
  readonly text: string;
  /** Sections included from their first line to their last. */
  readonly whole: number;
}
