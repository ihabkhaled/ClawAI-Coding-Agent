import {
  GIT_FAILURE_FIXES,
  GIT_FAILURE_MAX_CHARS,
  GIT_FAILURE_MAX_LINES,
  GIT_FAILURE_RULES,
  GIT_NOTHING_TO_COMMIT,
  GIT_PUSH_NOT_A_HOOK,
  GIT_PUSH_REFUSED,
} from './git-failure.constants';
import { redactText } from './redaction';
import { stripTerminalCodes } from './terminal-codes';

import type { FailedGitRun, GitFailureCause, GitFailureKind } from './git-failure.types';

/**
 * The root cause of a git operation that did not exit 0.
 *
 * Output is untrusted, so it only chooses between fixed answers; a hook that
 * prints git-like lines can at worst get the wrong one, never a bypass.
 */
export function gitFailureCause(operation: string, run: FailedGitRun): GitFailureCause {
  const kind = failureKind(operation, run);
  return { kind, lastLines: lastLines(run), usualFix: GIT_FAILURE_FIXES[kind] };
}

function failureKind(operation: string, run: FailedGitRun): GitFailureKind {
  if (run.timedOut) return 'timeout';
  // `git commit` exits 1 for an empty commit or a refusing hook; its own errors exit 128.
  if (operation === 'commit' && run.exitCode === 1) {
    return GIT_NOTHING_TO_COMMIT.test(run.stdout) ? 'nothing-to-commit' : 'hook';
  }
  const output = `${run.stdout}\n${run.stderr}`;
  const rule = GIT_FAILURE_RULES.find(
    (candidate) =>
      candidate.operations?.includes(operation) !== false && candidate.pattern.test(output),
  );
  if (rule !== undefined) return rule.kind;
  const stoppedByHook =
    operation === 'push' &&
    GIT_PUSH_REFUSED.test(run.stderr) &&
    !GIT_PUSH_NOT_A_HOOK.test(run.stderr);
  return stoppedByHook ? 'hook' : 'unknown';
}

/** Redacted before it is cut, so a cut can never leave half a secret unrecognised. */
function lastLines(run: FailedGitRun): string {
  const source = run.stderr.trim().length > 0 ? run.stderr : run.stdout;
  return redactText(stripTerminalCodes(source))
    .trimEnd()
    .split(/\r?\n/u)
    .slice(-GIT_FAILURE_MAX_LINES)
    .join('\n')
    .slice(-GIT_FAILURE_MAX_CHARS);
}

/** A failed git operation. The message carries the whole cause: it is all the model is shown. */
export class GitOperationError extends Error {
  constructor(
    readonly operation: string,
    readonly failure: GitFailureCause,
  ) {
    super(
      `git ${operation} failed (cause: ${failure.kind}). ${failure.usualFix}` +
        (failure.lastLines.length === 0 ? '' : `\nLast lines:\n${failure.lastLines}`),
    );
    this.name = 'GitOperationError';
  }
}
