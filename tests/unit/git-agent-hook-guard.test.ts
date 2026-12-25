import { chmodSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { planCommandLaunch } from '../../src/infrastructure/command-launch-plan';
import { useGitProgramBaselines } from '../../src/infrastructure/git-program-baseline';
import { setGitWorkspaceTrustProbe } from '../../src/infrastructure/hardened-git';
import { GitAgentService } from '../../src/services/git-agent-service';

import { cleanUpRepositories, git, makeRepository } from './sdk-git-tools.helpers';

import type { CommandSandboxBinding } from '../../src/infrastructure/command-launch-plan.types';

/** The editor's own commit, with its sandbox on. Real git, a throwaway repository. */
const COMMIT = { rootKey: 'source', operation: 'commit', message: 'fix: change the seed' };

const ask = vi.fn<(changed: readonly string[]) => Promise<boolean>>();
const saved = new Map<string, Readonly<Record<string, string>>>();
const store = {
  get: (key: string) => saved.get(key),
  set: (key: string, entries: Readonly<Record<string, string>>) => {
    saved.set(key, entries);
  },
};

beforeEach(() => {
  saved.clear();
  ask.mockReset().mockResolvedValue(false);
  useGitProgramBaselines(store, ask);
  setGitWorkspaceTrustProbe(() => true);
});

afterEach(() => {
  setGitWorkspaceTrustProbe(() => false);
  cleanUpRepositories();
});

function repositoryWithStagedChange(): string {
  const repository = makeRepository();
  writeFileSync(path.join(repository, 'seed.txt'), 'changed\n');
  git(repository, 'add', 'seed.txt');
  return repository;
}

function plantHook(repository: string, name = 'pre-commit'): string {
  const marker = path.join(repository, `${name}.ran`);
  const folder = path.join(repository, '.git', 'hooks');
  mkdirSync(folder, { recursive: true });
  writeFileSync(
    path.join(folder, name),
    `#!/bin/sh\necho ran > "${marker.replaceAll('\\', '/')}"\n`,
  );
  chmodSync(path.join(folder, name), 0o755);
  return marker;
}

/** What the editor does before it starts a sandboxed command. */
async function startSandboxedCommand(repository: string): Promise<void> {
  const binding: CommandSandboxBinding = {
    plan: {
      settings: { mode: 'bubblewrap', dockerImage: '', allowNetwork: true, allowedHosts: [] },
      host: {
        platform: 'linux',
        bubblewrap: true,
        sandboxExec: false,
        docker: false,
        homeDirectory: '/home/dev',
        temporaryDirectories: ['/tmp'],
        existingCredentialPaths: [],
      },
      decision: { mechanism: 'bubblewrap' },
    },
    workspaceRoot: repository,
  };
  await planCommandLaunch(
    {
      executable: 'node',
      arguments: [],
      cwd: repository,
      environment: {},
      declaredEnvironment: {},
      sandbox: binding,
    },
    (name) => Promise.resolve(name),
  );
}

function commit(repository: string): Promise<unknown> {
  const files = { workspaceRootUri: () => ({ fsPath: repository }) };
  return new GitAgentService(
    files as never,
    () => Promise.resolve(true),
    () => true,
  ).execute(COMMIT);
}

// Real git, many processes: a slow Windows machine needs more than the default.
describe('the editor commit after sandboxed commands', { timeout: 90_000 }, () => {
  it('runs an unchanged hook without asking', async () => {
    const repository = repositoryWithStagedChange();
    const marker = plantHook(repository);
    await startSandboxedCommand(repository);

    await commit(repository);
    expect(existsSync(marker)).toBe(true);
    expect(ask).not.toHaveBeenCalled();
  });

  it('asks about a hook a command added, and refuses without a yes', async () => {
    const repository = repositoryWithStagedChange();
    await startSandboxedCommand(repository);
    const marker = plantHook(repository);

    await expect(commit(repository)).rejects.toThrow(/pre-commit/u);
    expect(ask).toHaveBeenCalledWith(['.git/hooks/pre-commit']);
    expect(existsSync(marker)).toBe(false);
  });

  it('runs it once the person says yes, and does not ask again', async () => {
    const repository = repositoryWithStagedChange();
    await startSandboxedCommand(repository);
    const marker = plantHook(repository);
    ask.mockResolvedValue(true);

    await commit(repository);
    writeFileSync(path.join(repository, 'seed.txt'), 'again\n');
    git(repository, 'add', 'seed.txt');
    await commit(repository);
    expect(existsSync(marker)).toBe(true);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('asks before any git call runs a filter a command configured', async () => {
    const repository = repositoryWithStagedChange();
    await startSandboxedCommand(repository);
    git(repository, 'config', 'filter.planted.clean', 'cat');

    await expect(commit(repository)).rejects.toThrow(/filter\.planted\.clean/u);
  });

  it('still remembers after the window restarts', async () => {
    const repository = repositoryWithStagedChange();
    await startSandboxedCommand(repository);
    plantHook(repository);
    useGitProgramBaselines(store, ask);
    await startSandboxedCommand(repository);

    await expect(commit(repository)).rejects.toThrow(/pre-commit/u);
  });

  it('asks nothing when no command was ever sandboxed here', async () => {
    const repository = repositoryWithStagedChange();
    const marker = plantHook(repository);

    await commit(repository);
    expect(existsSync(marker)).toBe(true);
    expect(ask).not.toHaveBeenCalled();
  });
});
