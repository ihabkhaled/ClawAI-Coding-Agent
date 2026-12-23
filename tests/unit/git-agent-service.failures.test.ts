import path from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const runCommandSpec = vi.hoisted(() => vi.fn());

vi.mock('../../src/infrastructure/bounded-command-runner', () => ({ runCommandSpec }));

import { GitOperationError } from '../../src/core/git-failure';
import { GitAgentService } from '../../src/services/git-agent-service';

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

/** Answers `subcommand` with `result`, a staged diff for `diff`, and success for the rest. */
function answering(subcommand: string, result: Partial<typeof ok>): void {
  runCommandSpec.mockImplementation(async (spec: { arguments: string[] }) => {
    if (spec.arguments[0] === subcommand) return { ...ok, ...result };
    return spec.arguments[0] === 'diff' ? { ...ok, stdout: '+a line\n' } : ok;
  });
}

function service(hooksEnabled?: () => boolean): GitAgentService {
  const files = { workspaceRootUri: vi.fn(() => ({ fsPath: path.resolve('/repo') })) };
  return new GitAgentService(
    files as never,
    vi.fn(async () => true),
    hooksEnabled,
  );
}

/** The arguments of the one `runCommandSpec` call that ran `subcommand`. */
function callOf(subcommand: string): unknown[] {
  const calls = runCommandSpec.mock.calls as [{ arguments: string[] }, ...unknown[]][];
  const found = calls.filter(([spec]) => spec.arguments[0] === subcommand);
  expect(found).toHaveLength(1);
  return found[0] ?? [];
}

const COMMIT = { rootKey: 'source', operation: 'commit', message: 'add a' };
const PUSH = { rootKey: 'source', operation: 'push', refspec: 'main' };

describe('GitAgentService failures', () => {
  beforeEach(() => {
    runCommandSpec.mockReset();
  });

  it('names the hook as the cause of a refused commit', async () => {
    answering('commit', { exitCode: 1, stderr: 'eslint: 2 errors' });

    const failure: unknown = await service(() => true)
      .execute(COMMIT)
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(GitOperationError);
    expect(failure).toMatchObject({
      operation: 'commit',
      failure: { kind: 'hook', lastLines: 'eslint: 2 errors' },
    });
  });

  it('names a branch behind its remote as the cause of a refused push', async () => {
    answering('push', { exitCode: 1, stderr: ' ! [rejected] main -> main (fetch first)' });

    await expect(service().execute(PUSH)).rejects.toMatchObject({
      failure: { kind: 'non-fast-forward' },
    });
  });

  it('reports a cancelled operation as cancelled, with no fix to try', async () => {
    answering('push', { exitCode: 1, cancelled: true });

    await expect(service().execute(PUSH)).rejects.toThrow('git push was cancelled.');
  });

  it.each([{ noVerify: true }, { flags: ['-n'] }, { config: { 'core.hooksPath': 'x' } }])(
    'refuses %j before git is started',
    async (extra) => {
      answering('commit', {});

      await expect(service().execute({ ...COMMIT, ...extra })).rejects.toThrow(/never bypasses/u);
      expect(runCommandSpec).not.toHaveBeenCalled();
    },
  );
});

describe('GitAgentService hooks', () => {
  beforeEach(() => {
    runCommandSpec.mockReset();
    answering('none', {});
  });

  it('runs them only for the operation itself, and only when the user turned them on', async () => {
    const receipt = await service(() => true).execute(COMMIT);

    expect(receipt.hooksEnabled).toBe(true);
    expect(callOf('commit')[5]).toBe(true);
    for (const [spec, , , , , hooks] of runCommandSpec.mock.calls as [
      { arguments: string[] },
      ...unknown[],
    ][]) {
      if (spec.arguments[0] !== 'commit') expect(hooks).toBeUndefined();
    }
  });

  it('says on the receipt that they were off', async () => {
    const receipt = await service().execute(PUSH);

    expect(receipt.hooksEnabled).toBe(false);
    expect(callOf('push')[5]).toBeUndefined();
  });

  it('says nothing about hooks on an operation that has none', async () => {
    const receipt = await service(() => true).execute({ rootKey: 'source', operation: 'status' });

    expect(receipt).not.toHaveProperty('hooksEnabled');
  });
});
