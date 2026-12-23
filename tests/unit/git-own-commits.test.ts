import { beforeEach, describe, expect, it, vi } from 'vitest';

const runCommandSpec = vi.hoisted(() => vi.fn());

vi.mock('../../src/infrastructure/bounded-command-runner', () => ({ runCommandSpec }));

import { reportDay } from '../../src/core/daily-report';
import { COMMIT_FIELD_SEPARATOR, MAX_REPORT_COMMITS } from '../../src/core/daily-report.constants';
import { gitOwnCommits } from '../../src/infrastructure/git-own-commits';

const DAY = reportDay(new Date(2026, 11, 23, 12));
const EMAIL = 'me@example.test';
const HASH = 'a'.repeat(40);

const ok = {
  executablePath: 'git',
  executableHash: 'sha256:git',
  stdout: '',
  stderr: '',
  exitCode: 0,
  signal: null,
  startedAt: '2026-12-23T10:00:00.000Z',
  durationMs: 5,
  timedOut: false,
  cancelled: false,
  truncated: false,
};

interface Spec {
  readonly arguments: readonly string[];
}

function git(email: string | undefined, log: string, logExit = 0): void {
  runCommandSpec.mockImplementation(async (spec: Spec) => {
    if (spec.arguments[0] === 'config') {
      return email === undefined ? { ...ok, exitCode: 1 } : { ...ok, stdout: `${email}\n` };
    }
    return { ...ok, stdout: log, exitCode: logExit };
  });
}

function commitLine(email = EMAIL): string {
  const when = new Date(2026, 11, 23, 10).toISOString();
  return [HASH, email, when, 'Fix the login'].join(COMMIT_FIELD_SEPARATOR);
}

function logArguments(): readonly string[] {
  const calls = runCommandSpec.mock.calls as [Spec][];
  return calls.find(([spec]) => spec.arguments[0] === 'log')?.[0].arguments ?? [];
}

describe('gitOwnCommits', () => {
  beforeEach(() => {
    runCommandSpec.mockReset();
  });

  it('returns the commits of the configured user on the day', async () => {
    git(EMAIL, commitLine());

    const commits = await gitOwnCommits('/work', DAY);

    expect(commits?.map(({ subject }) => subject)).toEqual(['Fix the login']);
  });

  it('only reads: a bounded read of the log, merges left out, the address matched as text', async () => {
    git(EMAIL, '');

    await gitOwnCommits('/work', DAY);

    const args = logArguments();
    expect(args).toContain('--no-merges');
    expect(args).toContain('--fixed-strings');
    expect(args).toContain(`--author=<${EMAIL}>`);
    expect(args).toContain(`--max-count=${String(MAX_REPORT_COMMITS + 1)}`);
    expect(args.at(-1)).toBe('--');
    for (const [spec] of runCommandSpec.mock.calls as [{ expectedEffect: string }][]) {
      expect(spec.expectedEffect).toBe('read');
    }
  });

  it('drops a line whose author git matched loosely', async () => {
    git(EMAIL, commitLine('someone-else@example.test'));
    expect(await gitOwnCommits('/work', DAY)).toEqual([]);
  });

  it('is undefined, not empty, when git has no address, no repository or fails', async () => {
    git(undefined, '');
    expect(await gitOwnCommits('/work', DAY)).toBeUndefined();

    git(EMAIL, '', 128);
    expect(await gitOwnCommits('/work', DAY)).toBeUndefined();

    runCommandSpec.mockRejectedValue(new Error('spawn failed'));
    expect(await gitOwnCommits('/work', DAY)).toBeUndefined();
  });

  it('refuses an address with a space or a control character', async () => {
    git('a b@example.test', commitLine());
    expect(await gitOwnCommits('/work', DAY)).toBeUndefined();

    git('a\u0007b@example.test', commitLine());
    expect(await gitOwnCommits('/work', DAY)).toBeUndefined();
  });

  it('passes a cancelled run on rather than hiding it as "no commits"', async () => {
    const controller = new AbortController();
    controller.abort(new Error('closed'));
    runCommandSpec.mockRejectedValue(new Error('aborted'));

    await expect(gitOwnCommits('/work', DAY, controller.signal)).rejects.toThrow('closed');
  });
});
