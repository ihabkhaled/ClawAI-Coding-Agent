/** How a non-interactive run ended, in terms a pipeline can act on. */
export type HeadlessOutcome =
  | 'completed'
  | 'failed'
  | 'unusable'
  | 'unauthenticated'
  | 'blocked'
  | 'cancelled'
  | 'exhausted'
  | 'password-change-required';

/** The process exit codes this runner promises. */
export type HeadlessExitCode = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 130;
