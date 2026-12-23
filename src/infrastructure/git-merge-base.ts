import { gitOperationSchema } from '../core/git-operation';

import { runCommandSpec } from './bounded-command-runner';

const COMMIT = /^[a-f0-9]{40,64}$/u;

/** Whether Git may be handed this text as a branch: no option, range or glob. */
export function isBranchName(value: string): boolean {
  return gitOperationSchema.safeParse({ rootKey: 'review', operation: 'diff', ref: value }).success;
}

async function mergeBaseOf(
  cwd: string,
  ref: string,
  signal?: AbortSignal,
): Promise<string | undefined> {
  const result = await runCommandSpec(
    {
      executable: 'git',
      arguments: ['merge-base', ref, 'HEAD'],
      cwdRootKey: 'internal',
      cwd: '.',
      environment: {},
      timeoutMs: 60_000,
      outputLimitBytes: 65_536,
      expectedEffect: 'read',
      targetId: 'target:workspace',
      elevation: false,
    },
    cwd,
    signal,
  );
  const commit = result.stdout.trim();
  return result.exitCode === 0 && COMMIT.test(commit) ? commit : undefined;
}

/**
 * The commit this branch left its base at.
 *
 * Comparing with the tip of the base instead would show everything merged there
 * since as if this branch had removed it. A base that exists only on the remote
 * is common in a fresh clone, so `origin/<base>` is tried second.
 */
export async function gitMergeBase(
  cwd: string,
  baseBranch: string,
  signal?: AbortSignal,
): Promise<string | undefined> {
  if (!isBranchName(baseBranch)) return undefined;
  return (
    (await mergeBaseOf(cwd, baseBranch, signal)) ??
    (await mergeBaseOf(cwd, `origin/${baseBranch}`, signal))
  );
}
