import { describe, expect, it, vi } from 'vitest';

import { GhCiWatchSource } from '../../src/services/ci-watch-source';

import type { CommandResult } from '../../src/core/command-spec';

const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
const signal = new AbortController().signal;

function answer(stdout: string, patch: Partial<CommandResult> = {}): CommandResult {
  return {
    executablePath: 'gh',
    executableHash: 'sha256:0',
    stdout,
    stderr: '',
    exitCode: 0,
    signal: null,
    startedAt: '2026-12-23T00:00:00.000Z',
    durationMs: 1,
    timedOut: false,
    cancelled: false,
    truncated: false,
    forciblyTerminated: false,
    ...patch,
  };
}

function source(reply: (args: readonly string[]) => CommandResult) {
  const run = vi.fn(async (_executable: string, args: readonly string[]) => reply(args));
  return { run, source: new GhCiWatchSource(run) };
}

describe('GhCiWatchSource', () => {
  it('reads the head of a pull request and refuses a fork as not open', async () => {
    const pr = { state: 'OPEN', headRefName: 'feat/x', headRefOid: A, isCrossRepository: false };
    const mine = source(() => answer(JSON.stringify(pr)));
    await expect(
      mine.source.head('/r', { kind: 'pull-request', number: 7 }, signal),
    ).resolves.toEqual({ branch: 'feat/x', commit: A, open: true });
    const fork = source(() => answer(JSON.stringify({ ...pr, isCrossRepository: true })));
    await expect(
      fork.source.head('/r', { kind: 'pull-request', number: 7 }, signal),
    ).resolves.toMatchObject({ open: false });
  });

  it('refuses a head branch that is shaped like an option', async () => {
    const pr = { state: 'OPEN', headRefName: '--x', headRefOid: A, isCrossRepository: false };
    const bad = source(() => answer(JSON.stringify(pr)));
    await expect(
      bad.source.head('/r', { kind: 'pull-request', number: 7 }, signal),
    ).rejects.toThrow();
  });

  it('reads the checks of the exact commit, over every page', async () => {
    const entry = { name: 'u', status: 'completed', conclusion: 'success', html_url: null };
    const { source: gh, run } = source((args) => {
      const path = args[1] ?? '';
      if (path.includes('/status')) return answer('{"total":0,"statuses":[]}');
      const count = path.endsWith('page=1') ? 100 : 1;
      return answer(JSON.stringify({ total: 101, runs: Array(count).fill(entry) }));
    });
    await expect(gh.checks('/r', A, signal)).resolves.toMatchObject({ passed: 101 });
    expect(run).toHaveBeenCalledTimes(3);
    expect(run.mock.calls.every(([, args]) => (args[1] ?? '').includes(`/commits/${A}/`))).toBe(
      true,
    );
  });

  it('makes a short, cut or failed answer an error, never a pass', async () => {
    const short = source((args) =>
      answer(
        (args[1] ?? '').includes('/status') ? '{"total":0,"statuses":[]}' : '{"total":3,"runs":[]}',
      ),
    );
    await expect(short.source.checks('/r', A, signal)).rejects.toThrow('more checks');
    const cut = source(() => answer('{}', { truncated: true }));
    await expect(cut.source.checks('/r', A, signal)).rejects.toThrow();
    const failed = source(() => answer('', { exitCode: 1, stderr: 'HTTP 401' }));
    await expect(failed.source.checks('/r', A, signal)).rejects.toThrow('HTTP 401');
    await expect(failed.source.checks('/r', 'main', signal)).rejects.toThrow('full commit id');
  });

  it('fetches each failing job once and leaves out a missing log', async () => {
    const link = (job: number) => `https://github.com/o/r/actions/runs/1/job/${String(job)}`;
    const { source: gh, run } = source((args) =>
      args[3] === '5' ? answer('Error: boom') : answer('', { exitCode: 1 }),
    );
    const failing = [5, 5, 6].map((job) => ({
      name: 'u',
      bucket: 'fail' as const,
      link: link(job),
    }));
    await expect(gh.logs('/r', failing, signal)).resolves.toBe('Error: boom');
    expect(run).toHaveBeenCalledTimes(2);
    expect(run).toHaveBeenCalledWith(
      'gh',
      ['run', 'view', '--job', '5', '--log-failed'],
      '/r',
      signal,
    );
  });

  it('reads a change with its deletions and its lines', async () => {
    const { source: gh } = source((args) =>
      args.includes('--name-status')
        ? answer('M\0src/a b.ts\0D\0tests/a.test.ts\0')
        : answer('@@ -1 +1 @@\n-old\n+new\n'),
    );
    await expect(gh.changes('/r', A, B, signal)).resolves.toEqual({
      paths: ['src/a b.ts', 'tests/a.test.ts'],
      deletedPaths: ['tests/a.test.ts'],
      addedLines: ['+new'],
      removedLines: ['-old'],
    });
  });

  it('reads the local checkout', async () => {
    const { source: gh } = source((args) =>
      args[0] === 'branch'
        ? answer('main\n')
        : answer(args[0] === 'rev-parse' ? `${A}\n` : ' M a\n'),
    );
    await expect(gh.checkout('/r', signal)).resolves.toEqual({
      branch: 'main',
      commit: A,
      clean: false,
    });
  });
});
