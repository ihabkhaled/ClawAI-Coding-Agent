/** A file the agent writes: its workspace folder as a URI, and its path inside it. */
export interface AfterEditTarget {
  readonly root: string;
  readonly path: string;
  /** The file did not exist before this edit, so it had no problems of its own. */
  readonly created: boolean;
}

/** The same file once it is written, with the text the agent put in it. */
export interface WrittenFile extends AfterEditTarget {
  readonly text: string;
}

/** One error from a language server or linter. Its message is untrusted text. */
export interface EditorProblem {
  /** One-based. */
  readonly line: number;
  readonly column: number;
  readonly source?: string;
  readonly code?: string;
  readonly message: string;
  /** The text of that line, so an error that only moved is still recognized. */
  readonly lineText: string;
}

export interface ProblemReading {
  /** False when nothing reported on the current text in time. Never read it as "clean". */
  readonly checked: boolean;
  readonly problems: readonly EditorProblem[];
  /** Hash of the text that was read, when the file was open. */
  readonly textHash?: string;
}

export type AfterEditStatus = 'new-errors' | 'no-new-errors' | 'not-checked' | 'stopped';

export interface FileOutcome {
  readonly path: string;
  readonly status: AfterEditStatus;
  readonly problems: readonly EditorProblem[];
  /** True only for the edit on which the repair limit was reached. */
  readonly justStopped?: boolean;
}

/** What the agent is told about the files it just wrote. */
export interface AfterEditReport {
  readonly status: AfterEditStatus;
  readonly note: string;
  /** Fenced JSON records, present only when there are new errors. */
  readonly problems?: string;
  /** How many new errors there are, before the list was cut. */
  readonly total: number;
}
