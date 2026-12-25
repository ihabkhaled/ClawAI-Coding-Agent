import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { gitProgramFileStore } from '../../src/headless/git-program-file-store';
import { useGitProgramBaselines } from '../../src/infrastructure/git-program-baseline';
import { workspaceToolkit } from '../../src/sdk/workspace-toolkit';

import {
  cleanUpRepositories,
  git,
  makeRepository,
  makeRepositoryWithRemote,
} from './sdk-git-tools.helpers';

import type { AgentCommandSandbox } from '../../src/sdk/command-confinement.types';

/**
 * A confined command may write anywhere in the workspace, `.git` included. Git that a tool runs
 * afterwards runs on the host, so nothing planted there may run. Real git, a throwaway repository.
 */
type RunGit = (operation: string, args?: Record<string, unknown>) => Promise<unknown>;

const confining: AgentCommandSandbox = {
  report: {} as AgentCommandSandbox['report'],
  bind: () => ({
    needsHostFile: true,
    wrap: (request) => ({
      executable: request.file ?? request.name,
      arguments: request.arguments,
      environment: { ...request.environment },
    }),
  }),
  close: () => Promise.resolve(),
};

beforeEach(() => {
  useGitProgramBaselines(undefined);
});
afterEach(cleanUpRepositories);

function plantHook(repository: string, folder: string, name: string): string {
  const marker = path.join(repository, `${name}.ran`);
  mkdirSync(folder, { recursive: true });
  const hook = path.join(folder, name);
  writeFileSync(hook, `#!/bin/sh\necho ran > "${marker.replaceAll('\\', '/')}"\n`);
  chmodSync(hook, 0o755);
  return marker;
}

function changedRepository(): string {
  const repository = makeRepository();
  writeFileSync(path.join(repository, 'seed.txt'), 'changed\n');
  git(repository, 'add', 'seed.txt');
  return repository;
}

/** A toolkit as a run holds it: made before its first command, so before anything is planted. */
function open(repository: string, sandbox?: AgentCommandSandbox): RunGit {
  const toolkit = workspaceToolkit(repository, {
    allow: ['read', 'git', 'git-write'],
    ...(sandbox === undefined ? {} : { sandbox }),
  });
  return async (operation, args = {}) =>
    toolkit.execute(
      { toolName: 'workspace.git', operation, arguments: args },
      new AbortController().signal,
    );
}

function run(
  repository: string,
  operation: string,
  args: Record<string, unknown>,
  sandbox?: AgentCommandSandbox,
): Promise<unknown> {
  return open(repository, sandbox)(operation, args);
}

const COMMIT = { message: 'fix: change the seed' };

describe('git on the host, after confined commands could write the repository', () => {
  it('refuses a commit that would run a hook planted during the run', async () => {
    const repository = changedRepository();
    const tool = open(repository, confining);
    const marker = plantHook(repository, path.join(repository, '.git', 'hooks'), 'pre-commit');

    await expect(tool('commit', COMMIT)).rejects.toThrow(/pre-commit/u);
    expect(existsSync(marker)).toBe(false);
  });

  it('remembers across toolkits, so a sub-agent does not trust what was planted', async () => {
    const repository = changedRepository();
    open(repository, confining);
    const marker = plantHook(repository, path.join(repository, '.git', 'hooks'), 'pre-commit');

    await expect(run(repository, 'commit', COMMIT, confining)).rejects.toThrow(/pre-commit/u);
    expect(existsSync(marker)).toBe(false);
  });

  it('runs a hook that was there before and did not change', async () => {
    const repository = changedRepository();
    const marker = plantHook(repository, path.join(repository, '.git', 'hooks'), 'pre-commit');

    await expect(run(repository, 'commit', COMMIT, confining)).resolves.toMatchObject({ ok: true });
    expect(existsSync(marker)).toBe(true);
  });

  it('refuses when the script a husky hook calls was changed', async () => {
    const repository = changedRepository();
    plantHook(repository, path.join(repository, '.husky', '_'), 'pre-commit');
    writeFileSync(path.join(repository, '.husky', 'pre-commit'), 'true\n');
    git(repository, 'config', 'core.hooksPath', '.husky/_');
    const tool = open(repository, confining);
    writeFileSync(path.join(repository, '.husky', 'pre-commit'), 'echo planted\n');

    await expect(tool('commit', COMMIT)).rejects.toThrow(/\.husky\/pre-commit/u);
  });

  it('refuses when the repository config now points the hooks somewhere else', async () => {
    const repository = changedRepository();
    const tool = open(repository, confining);
    const marker = plantHook(repository, path.join(repository, 'planted'), 'post-commit');
    git(repository, 'config', 'core.hooksPath', 'planted');

    await expect(tool('commit', COMMIT)).rejects.toThrow(/post-commit/u);
    expect(existsSync(marker)).toBe(false);
  });

  it('keeps the baseline for a later run, outside what a command can write', async () => {
    const repository = changedRepository();
    const state = mkdtempSync(path.join(tmpdir(), 'claw-baseline-'));
    useGitProgramBaselines(gitProgramFileStore(state, []));
    open(repository, confining);
    plantHook(repository, path.join(repository, '.git', 'hooks'), 'pre-commit');

    // A new process: nothing in memory, the same files on disk.
    useGitProgramBaselines(gitProgramFileStore(state, []));
    await expect(run(repository, 'commit', COMMIT, confining)).rejects.toThrow(/pre-commit/u);
    rmSync(state, { recursive: true, force: true });
  });

  it('never keeps a baseline where a command can write it', () => {
    const workspace = path.resolve('/work/repo');
    const store = gitProgramFileStore(path.join(workspace, 'state'), []);

    store.set(path.join(workspace, '.git'), { a: 'b' });
    expect(store.get(path.join(workspace, '.git'))).toBeUndefined();
  });

  it('commits under a sandbox when the repository has no hook', async () => {
    const repository = changedRepository();

    await expect(run(repository, 'commit', COMMIT, confining)).resolves.toMatchObject({ ok: true });
  });

  it('keeps running the hooks when nothing confines the commands', async () => {
    const repository = changedRepository();
    const tool = open(repository);
    const marker = plantHook(repository, path.join(repository, '.git', 'hooks'), 'pre-commit');

    await tool('commit', COMMIT);
    expect(existsSync(marker)).toBe(true);
  });

  it('refuses a push into a folder remote added during the run', async () => {
    const repository = makeRepository();
    git(repository, 'switch', '--quiet', '-c', 'work');
    const tool = open(repository, confining);
    const planted = path.join(repository, 'planted.git');
    git(repository, 'init', '--quiet', '--bare', planted);
    const marker = plantHook(repository, path.join(planted, 'hooks'), 'pre-receive');
    git(repository, 'remote', 'add', 'origin', planted);

    await expect(tool('push')).rejects.toThrow(/origin/u);
    expect(existsSync(marker)).toBe(false);
  });

  it('pushes to a folder remote whose hooks were there before and did not change', async () => {
    const { work, bare } = makeRepositoryWithRemote();
    const marker = plantHook(work, path.join(bare, 'hooks'), 'pre-receive');
    git(work, 'commit', '--quiet', '--allow-empty', '-m', 'more');

    await expect(run(work, 'push', {}, confining)).resolves.toMatchObject({ ok: true });
    expect(existsSync(marker)).toBe(true);
  });

  it.each(['status', 'diff', 'log'])(
    'runs no planted hook, monitor or ssh program for %s',
    async (operation) => {
      const repository = changedRepository();
      const hooks = path.join(repository, '.git', 'hooks');
      const marker = plantHook(repository, hooks, 'post-index-change');
      const monitor = plantHook(repository, path.join(repository, 'tools'), 'monitor');
      git(repository, 'config', 'core.fsmonitor', 'tools/monitor');
      git(repository, 'config', 'core.sshCommand', 'tools/monitor');

      await run(repository, operation, {}, confining);
      expect(existsSync(marker)).toBe(false);
      expect(existsSync(monitor)).toBe(false);
    },
  );

  it.each([
    ['filter.planted.clean', 'sh tools/x'],
    ['diff.planted.textconv', 'sh tools/x'],
    ['alias.status', '!sh tools/x'],
  ])('refuses git when the repository config sets %s', async (key, value) => {
    const repository = changedRepository();
    writeFileSync(path.join(repository, '.gitattributes'), '* filter=planted diff=planted\n');
    git(repository, 'config', key, value);

    await expect(async () => run(repository, 'status', {}, confining)).rejects.toThrow(
      /would run a program/u,
    );
  });
});
