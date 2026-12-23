import { gitFailureCause } from '../core/git-failure';

import { outcome } from './git-tools-run';

import type { GitRunResult } from './git-tools.types';

/**
 * `outcome`, plus the root cause when git failed: `failure` in one sentence and
 * `cause` as fields. A call the user aborted has no cause to fix.
 */
export function operationOutcome(
  operation: string,
  result: GitRunResult,
  extra: Readonly<Record<string, unknown>> = {},
): Record<string, unknown> {
  if (result.aborted || (result.exitCode === 0 && !result.timedOut)) return outcome(result, extra);
  const cause = gitFailureCause(operation, result);
  return outcome(result, {
    ...extra,
    failure: `The ${operation} did not happen: ${cause.usualFix}`,
    cause,
  });
}
