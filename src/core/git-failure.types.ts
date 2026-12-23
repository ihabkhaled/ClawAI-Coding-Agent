/** Why a git operation failed, as far as git's own words tell. */
export type GitFailureKind =
  | 'hook'
  | 'gate'
  | 'non-fast-forward'
  | 'missing-identity'
  | 'conflict'
  | 'local-changes'
  | 'nothing-to-commit'
  | 'authentication'
  | 'timeout'
  | 'unknown';

/** The root cause handed back to the model with a failed git operation. */
export interface GitFailureCause {
  readonly kind: GitFailureKind;
  /** The failing command's last lines: colour codes removed, secrets redacted. Untrusted text. */
  readonly lastLines: string;
  /** What usually fixes it. Fixed text, never taken from the output, never a bypass. */
  readonly usualFix: string;
}

/** What the classifier needs to know about a finished git process. */
export interface FailedGitRun {
  readonly exitCode: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly timedOut: boolean;
}

/** One line of git output that settles the cause. */
export interface GitFailureRule {
  readonly kind: GitFailureKind;
  /** The operations it applies to; every operation when absent. */
  readonly operations?: readonly string[];
  readonly pattern: RegExp;
}
