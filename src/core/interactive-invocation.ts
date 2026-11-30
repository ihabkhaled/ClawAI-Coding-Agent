import {
  UNATTENDED_ENVIRONMENT_VARIABLES,
  UNSET_ENVIRONMENT_VALUES,
} from './interactive-invocation.constants';

import type { InvocationStreams } from './interactive-invocation.types';

/**
 * Whether a person is at the keyboard for this CLI run: a terminal on both
 * stdin and stderr (stdout may be piped to a file) and no CI environment. A
 * cron job, a pipeline, a runner and a script with no terminal are unattended,
 * and an unattended run does not count anybody online.
 */
export function isInteractiveInvocation(
  streams: InvocationStreams,
  environment: Readonly<Record<string, string | undefined>>,
): boolean {
  if (!streams.stdinTty || !streams.stderrTty) return false;
  return UNATTENDED_ENVIRONMENT_VARIABLES.every((name) =>
    UNSET_ENVIRONMENT_VALUES.includes((environment[name] ?? '').trim().toLowerCase()),
  );
}
