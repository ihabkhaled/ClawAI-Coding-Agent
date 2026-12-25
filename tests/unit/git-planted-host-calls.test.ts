import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { runBoundedCommand, runCommandSpec } from '../../src/infrastructure/bounded-command-runner';
import {
  rememberGitPrograms,
  useGitProgramBaselines,
} from '../../src/infrastructure/git-program-baseline';
import { prepareGitSpawn, setGitWorkspaceTrustProbe } from '../../src/infrastructure/hardened-git';
import { createWorktree } from '../../src/sdk/agent-team-worktree';
import { dirtyEntries, revertEntries } from '../../src/sdk/write-scope-git';

import { cleanUpRepositories, git, makeRepository } from './sdk-git-tools.helpers';

/**
 * Every other way our own code starts git on the host, after a confined command could write the
 * repository. Real git, throwaway repositories; a planted program only writes a marker file.
 */
const ask = vi.fn<(changed: readonly string[]) => Promise<boolean>>();

beforeEach(() => {
  ask.mockReset().mockResolvedValue(false);
  useGitProgramBaselines(undefined, ask);
});

afterEach(() => {
  setGitWorkspaceTrustProbe(() => false);
  useGitProgramBaselines(undefined);
  cleanUpRepositories();
});

const posix = (value: string): string => value.replaceAll('\\', '/');

/** A shell line that leaves `marker` behind and passes its input through, as a filter must. */
const filterLine = (marker: string): string => `echo ran > "${posix(marker)}"; cat`;

/** Git reads a file again, through its filter, only when the file looks touched. */
function touch(file: string): void {
  const later = new Date(Date.now() + 60_000);
  utimesSync(file, later, later);
}

function plantFilter(repository: string, name = 'seed.txt'): string {
  const marker = path.join(repository, '..', 'filter.ran');
  writeFileSync(path.join(repository, '.gitattributes'), '* filter=planted\n');
  git(repository, 'config', 'filter.planted.clean', filterLine(marker));
  git(repository, 'config', 'filter.planted.smudge', filterLine(marker));
  touch(path.join(repository, name));
  return marker;
}

function status(cwd: string): Promise<unknown> {
  return runCommandSpec(
    {
      executable: 'git',
      arguments: ['status', '--porcelain'],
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
  );
}

/** The editor: a trusted workspace, and a sandboxed command about to start in `repository`. */
function editorWithSandbox(repository: string): void {
  setGitWorkspaceTrustProbe(() => true);
  rememberGitPrograms(repository);
}

describe('host git reads in the editor, after sandboxed commands', { timeout: 90_000 }, () => {
  it('asks before a panel read runs a planted filter', async () => {
    const repository = makeRepository();
    editorWithSandbox(repository);
    const marker = plantFilter(repository);

    await expect(status(repository)).rejects.toThrow(/filter\.planted\.clean/u);
    expect(ask).toHaveBeenCalled();
    expect(existsSync(marker)).toBe(false);
  });

  it('runs it after a yes', async () => {
    const repository = makeRepository();
    editorWithSandbox(repository);
    const marker = plantFilter(repository);
    ask.mockResolvedValue(true);

    await status(repository);
    expect(existsSync(marker)).toBe(true);
  });

  it('refuses the plain bounded runner too', async () => {
    const repository = makeRepository();
    editorWithSandbox(repository);
    const marker = plantFilter(repository);

    await expect(
      runBoundedCommand('git', ['status'], repository, new AbortController().signal),
    ).rejects.toThrow(/filter\.planted/u);
    expect(existsSync(marker)).toBe(false);
  });

  it('refuses a team worktree that would run a planted smudge filter', () => {
    const repository = makeRepository();
    editorWithSandbox(repository);
    const marker = plantFilter(repository);
    const state = path.join(repository, '..', 'state');

    const made = createWorktree(repository, {
      stateDirectory: state,
      runKey: 'run',
      name: 'child',
    });
    expect(typeof made).toBe('string');
    expect(existsSync(marker)).toBe(false);
  });

  it('refuses a filter planted in a submodule', async () => {
    const source = makeRepository();
    const repository = makeRepository();
    git(
      repository,
      '-c',
      'protocol.file.allow=always',
      'submodule',
      'add',
      '--quiet',
      source,
      'sub',
    );
    git(repository, 'commit', '--quiet', '-m', 'sub');
    editorWithSandbox(repository);
    const module = path.join(repository, 'sub');
    const marker = path.join(repository, '..', 'filter.ran');
    git(module, 'config', 'filter.planted.clean', filterLine(marker));
    writeFileSync(path.join(module, '.gitattributes'), '* filter=planted\n');
    touch(path.join(module, 'seed.txt'));

    await expect(status(repository)).rejects.toThrow(/filter\.planted\.clean/u);
    expect(existsSync(marker)).toBe(false);
  });

  it('keeps reading when only a hook was added, which a read never runs', async () => {
    const repository = makeRepository();
    editorWithSandbox(repository);
    git(repository, 'config', 'core.hooksPath', 'planted');
    mkdirSync(path.join(repository, 'planted'));
    writeFileSync(path.join(repository, 'planted', 'post-index-change'), '#!/bin/sh\nexit 1\n');
    chmodSync(path.join(repository, 'planted', 'post-index-change'), 0o755);

    await status(repository);
    expect(ask).not.toHaveBeenCalled();
  });

  it('keeps reading after a command made a new repository', async () => {
    const repository = makeRepository();
    const folder = path.join(repository, '..', 'fresh');
    mkdirSync(folder);
    editorWithSandbox(folder);
    git(folder, 'init', '--quiet');

    await status(folder);
    expect(ask).not.toHaveBeenCalled();
  });
});

describe('the write-scope revert, after sandboxed commands', { timeout: 90_000 }, () => {
  function outsideFolder(repository: string): string {
    const outside = path.join(repository, '..', 'outside');
    mkdirSync(outside);
    writeFileSync(path.join(outside, 'seed.txt'), 'mine\n');
    return outside;
  }

  function revertSeed(repository: string): void {
    revertEntries(repository, [{ path: 'seed.txt', kind: 'tracked' }]);
  }

  it('does not write into a work tree a command pointed git at', () => {
    const repository = makeRepository();
    rememberGitPrograms(repository);
    const outside = outsideFolder(repository);
    git(repository, 'config', 'core.worktree', posix(outside));

    revertSeed(repository);
    expect(dirtyEntries(repository)).toBeUndefined();
    expect(readFileSync(path.join(outside, 'seed.txt'), 'utf8')).toBe('mine\n');
  });

  it('does not follow a replaced .git', () => {
    const repository = makeRepository();
    rememberGitPrograms(repository);
    const outside = outsideFolder(repository);
    const moved = path.join(repository, 'moved.git');
    renameSync(path.join(repository, '.git'), moved);
    writeFileSync(path.join(repository, '.git'), `gitdir: ${posix(moved)}\n`);
    git(repository, 'config', 'core.worktree', posix(outside));

    revertSeed(repository);
    expect(readFileSync(path.join(outside, 'seed.txt'), 'utf8')).toBe('mine\n');
  });
});

describe('git started by gh', { timeout: 90_000 }, () => {
  it('does not run a monitor program the repository names', () => {
    const repository = makeRepository();
    const marker = path.join(repository, '..', 'monitor.ran');
    git(repository, 'config', 'core.fsmonitor', `echo ran > "${posix(marker)}"; false`);
    setGitWorkspaceTrustProbe(() => true);

    const prepared = prepareGitSpawn('gh', ['pr', 'create'], repository, process.env);
    // `gh pr create` runs `git status` itself, with the environment it was given.
    execFileSync('git', ['status'], { cwd: repository, env: prepared.environment });
    expect(existsSync(marker)).toBe(false);
  });

  it('is refused in an untrusted workspace whose config names a program', () => {
    const repository = makeRepository();
    plantFilter(repository);

    expect(() => prepareGitSpawn('gh', ['pr', 'view'], repository, process.env)).toThrow(
      /filter\.planted/u,
    );
  });
});
