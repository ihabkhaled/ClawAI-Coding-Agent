/** Where baselines are kept: never somewhere a sandboxed command can write. */
export interface GitBaselineStore {
  readonly get: (key: string) => Readonly<Record<string, string>> | undefined;
  readonly set: (key: string, entries: Readonly<Record<string, string>>) => void;
}

/** Puts the changed files and settings to the person; false, or no answer, refuses. */
export type GitProgramApproval = (changed: readonly string[]) => Promise<boolean>;

/** What differs from the baseline, and how to make the present state the baseline. */
export interface GitProgramReview {
  readonly changed: readonly string[];
  /** All of the present state, or only the named entries. */
  readonly accept: (names?: readonly string[]) => void;
}
