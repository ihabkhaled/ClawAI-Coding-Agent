import { runCommandSpec } from './bounded-command-runner';

import type { CommandResult } from '../core/command-spec';

interface WorktreeGitOptions {
  readonly signal?: AbortSignal;
  readonly stdin?: string;
  /** Exit codes that are an answer rather than a failure. */
  readonly accept?: readonly number[];
}

/** One git call for worktree upkeep. A failed or cut-off answer is an error, never a shorter list. */
export async function worktreeGit(
  cwd: string,
  arguments_: readonly string[],
  options: WorktreeGitOptions = {},
): Promise<string> {
  const result: CommandResult = await runCommandSpec(
    {
      executable: 'git',
      arguments: [...arguments_],
      cwdRootKey: 'internal',
      cwd: '.',
      environment: {},
      timeoutMs: 120_000,
      outputLimitBytes: 16_777_216,
      expectedEffect: 'local-mutation',
      targetId: 'target:workspace',
      elevation: false,
      ...(options.stdin === undefined ? {} : { stdin: options.stdin }),
    },
    cwd,
    options.signal,
  );
  if (result.exitCode === null || !(options.accept ?? [0]).includes(result.exitCode))
    throw new Error(result.stderr || `Git exited with ${String(result.exitCode)}`);
  if (result.truncated) throw new Error('The answer from git was too long to use');
  return result.stdout;
}
