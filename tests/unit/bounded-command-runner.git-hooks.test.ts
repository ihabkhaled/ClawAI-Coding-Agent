import { afterEach, describe, expect, it } from 'vitest';

import { runCommandSpec } from '../../src/infrastructure/bounded-command-runner';
import { setGitWorkspaceTrustProbe } from '../../src/infrastructure/hardened-git';

import {
  cleanUpRepositories,
  git,
  installHook,
  makeRepository,
  writeIn,
} from './sdk-git-tools.helpers';

import type { CommandResult } from '../../src/core/command-spec';

afterEach(() => {
  setGitWorkspaceTrustProbe(() => false);
  cleanUpRepositories();
});

/** A repository with one staged file and a pre-commit hook that always refuses. */
function refusingRepository(): string {
  const repository = makeRepository();
  installHook(repository, 'pre-commit', 'echo refused >&2\nexit 1');
  writeIn(repository, 'a.txt', 'a');
  git(repository, 'add', 'a.txt');
  return repository;
}

function commit(cwd: string, gitHooks?: boolean): Promise<CommandResult> {
  const specification = {
    executable: 'git',
    arguments: ['commit', '-m', 'add a'],
    cwdRootKey: 'internal',
    timeoutMs: 30_000,
    outputLimitBytes: 65_536,
    expectedEffect: 'local-mutation',
    targetId: 'target:workspace',
  };
  return runCommandSpec(specification, cwd, undefined, {}, undefined, gitHooks);
}

describe('runCommandSpec git hooks', () => {
  it('runs the hook when asked to, in a trusted workspace', async () => {
    setGitWorkspaceTrustProbe(() => true);
    const repository = refusingRepository();

    const result = await commit(repository, true);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('refused');
    expect(git(repository, 'log', '--format=%s')).toBe('seed');
  });

  it('refuses in an untrusted workspace', async () => {
    const repository = refusingRepository();

    await expect(commit(repository, true)).rejects.toThrow(/trusted workspace/u);
    expect(git(repository, 'log', '--format=%s')).toBe('seed');
  });

  it('keeps hooks off for every caller that does not ask', async () => {
    setGitWorkspaceTrustProbe(() => true);

    const result = await commit(refusingRepository());

    expect(result.exitCode).toBe(0);
    expect(result.stderr).not.toContain('refused');
  });
});
