/** Who makes the bug happen while the temporary lines are in place. */
export type DebugReproduction = 'agent' | 'user';

/** One temporary line debug mode left in a file. */
export interface ProbeLine {
  /** Counted from 1, as the editor shows it. */
  readonly line: number;
  readonly text: string;
  /** Whether deleting the whole line can only delete the log statement. */
  readonly removable: boolean;
}

export interface ProbeRemoval {
  readonly content: string;
  readonly removed: number;
}

/** The marked lines of some program output, ready to be quoted in a prompt. */
export interface ProbeEvidence {
  /** How many marked lines the output held, before the limit. */
  readonly found: number;
  readonly text: string;
}
