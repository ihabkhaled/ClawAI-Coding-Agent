export interface FileChoice {
  readonly files: readonly string[];
  readonly words: readonly string[];
}

/** One step as the model wrote it. Nothing in it is true until the place was checked. */
export interface DraftStep {
  readonly id: string;
  readonly title: string;
  readonly detail: string;
  readonly path: string;
  readonly line: number;
  /** Copied from the line, so the place can be checked and not only the file's existence. */
  readonly code: string;
}

export interface DraftArrow {
  readonly from: string;
  readonly to: string;
  readonly label: string;
}

export interface DraftCodeMap {
  readonly title: string;
  readonly steps: readonly DraftStep[];
  readonly arrows: readonly DraftArrow[];
  /** Steps that were not in the agreed shape or over the limit. */
  readonly malformed: number;
}

export interface CodeMapStep {
  readonly title: string;
  readonly detail: string;
  readonly path: string;
  readonly line: number;
}

/** `from` and `to` are positions in `steps`. */
export interface CodeMapArrow {
  readonly from: number;
  readonly to: number;
  readonly label: string;
}

/** Every step names a line that was read and compared. */
export interface CodeMap {
  readonly title: string;
  readonly steps: readonly CodeMapStep[];
  readonly arrows: readonly CodeMapArrow[];
  /** Steps left out because their place was wrong. */
  readonly dropped: number;
}
