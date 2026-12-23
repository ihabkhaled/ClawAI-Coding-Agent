import type { GhRunner } from '../sdk/pr-tool.types';
import type { PullRequestActionsDependencies } from './pull-request-actions-service.types';

/**
 * The editor's bounded command runner in the shape the shared GitHub reads take.
 *
 * It never rejects: a `gh` that is missing is a failed run with the reason in
 * `stderr`. With `whole`, an answer whose middle was dropped is a failure too,
 * for a reader that would otherwise mistake a cut diff for a complete one.
 */
export function ghRunner(run: PullRequestActionsDependencies['run'], whole = false): GhRunner {
  return async (args, cwd, signal) => {
    try {
      const result = await run('gh', args, cwd, signal);
      const cut = whole && result.truncated;
      return {
        exitCode: cut ? -1 : (result.exitCode ?? -1),
        stdout: cut ? '' : result.stdout,
        stderr: cut ? 'The answer of gh is too large to read whole.' : result.stderr,
        timedOut: result.timedOut,
        aborted: result.cancelled,
      };
    } catch (error: unknown) {
      const stderr = error instanceof Error ? error.message : 'gh could not be started';
      return {
        exitCode: -1,
        stdout: '',
        stderr,
        timedOut: false,
        aborted: signal?.aborted === true,
      };
    }
  };
}
