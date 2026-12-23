import { parseOwnCommits } from '../core/daily-report';
import { COMMIT_FIELD_SEPARATOR, MAX_REPORT_COMMITS } from '../core/daily-report.constants';

import { runCommandSpec } from './bounded-command-runner';

import type { OwnCommit, ReportDay } from '../core/daily-report.types';

/** One address: no spaces and no control characters. */
const EMAIL = /^[^\s\p{Cc}]{1,254}$/u;

async function gitOutput(
  cwd: string,
  args: readonly string[],
  signal?: AbortSignal,
): Promise<string | undefined> {
  const result = await runCommandSpec(
    {
      executable: 'git',
      arguments: [...args],
      cwdRootKey: 'internal',
      cwd: '.',
      environment: {},
      timeoutMs: 30_000,
      outputLimitBytes: 1_048_576,
      expectedEffect: 'read',
      targetId: 'target:workspace',
      elevation: false,
    },
    cwd,
    signal,
  );
  return result.exitCode === 0 ? result.stdout : undefined;
}

/** Without the fraction, which older versions of git do not read. */
function gitTime(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/u, 'Z');
}

/**
 * The commits of the configured git user on one day, on any local branch.
 *
 * Undefined when git cannot say: no repository, no commit yet, or no address
 * configured. Merge commits are left out, as they hold no work of their own. One
 * more than the page shows is read, so the page can say that it was cut.
 */
export async function gitOwnCommits(
  cwd: string,
  day: ReportDay,
  signal?: AbortSignal,
): Promise<readonly OwnCommit[] | undefined> {
  try {
    const email = (await gitOutput(cwd, ['config', '--get', 'user.email'], signal))?.trim();
    if (email === undefined || !EMAIL.test(email)) return undefined;
    const fields = ['%H', '%ae', '%cI', '%s'].join(COMMIT_FIELD_SEPARATOR);
    const output = await gitOutput(
      cwd,
      [
        'log',
        '--no-merges',
        '--no-color',
        '--fixed-strings',
        '--regexp-ignore-case',
        `--max-count=${String(MAX_REPORT_COMMITS + 1)}`,
        `--author=<${email}>`,
        `--since=${gitTime(day.start)}`,
        `--until=${gitTime(day.end)}`,
        `--pretty=format:${fields}`,
        '--branches',
        'HEAD',
        '--',
      ],
      signal,
    );
    return output === undefined ? undefined : parseOwnCommits(output, email, day);
  } catch {
    signal?.throwIfAborted();
    return undefined;
  }
}
