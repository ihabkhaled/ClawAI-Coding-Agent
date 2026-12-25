import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { hookReferences } from '../../src/core/hook-references';
import {
  guardGitPrograms,
  rememberGitPrograms,
  useGitProgramBaselines,
} from '../../src/infrastructure/git-program-baseline';
import { workspaceToolkit } from '../../src/sdk/workspace-toolkit';

import { cleanUpRepositories, git, makeRepository } from './sdk-git-tools.helpers';

import type { AgentCommandSandbox } from '../../src/sdk/command-confinement.types';

/**
 * A hook that did not change can still run a file that did. The files a hook (or husky, lefthook,
 * lint-staged and the package.json scripts it starts) names are checked before git runs hooks.
 * Real git, throwaway repositories. Every hook ends early, so nothing of the named files runs.
 */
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

const ask = vi.fn<(changed: readonly string[]) => Promise<boolean>>();

beforeEach(() => {
  ask.mockReset().mockResolvedValue(false);
  useGitProgramBaselines(undefined, ask);
});
afterEach(cleanUpRepositories);

function write(repository: string, file: string, content: string): void {
  const target = path.join(repository, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, content);
}

const PACKAGE: Readonly<Record<string, unknown>> & { scripts: Record<string, string> } = {
  name: 'ordinary',
  version: '1.0.0',
  scripts: { test: 'npm run lint', lint: 'node scripts/lint.mjs', build: 'tsc -p .' },
  'lint-staged': { '*.ts': 'eslint --fix' },
  devDependencies: { husky: '9.0.0' },
};

/** A husky 9 layout: `_` forwards to the scripts beside it. */
function huskyRepository(preCommit: string): string {
  const repository = makeRepository();
  write(repository, 'package.json', JSON.stringify(PACKAGE, undefined, 2));
  write(repository, '.husky/_/pre-commit', '#!/bin/sh\nexit 0\n');
  chmodSync(path.join(repository, '.husky/_/pre-commit'), 0o755);
  write(repository, '.husky/pre-commit', preCommit);
  write(repository, 'scripts/lint.sh', 'echo lint\n');
  write(repository, 'scripts/lint.mjs', 'process.exit(0);\n');
  write(repository, 'CHANGELOG.md', '# Changes\n');
  git(repository, 'config', 'core.hooksPath', '.husky/_');
  git(repository, 'add', 'seed.txt', 'package.json');
  return repository;
}

type RunGit = (operation: string, args?: Record<string, unknown>) => Promise<unknown>;

function open(repository: string): RunGit {
  const toolkit = workspaceToolkit(repository, {
    allow: ['read', 'git', 'git-write'],
    sandbox: confining,
  });
  return async (operation, args = {}) =>
    toolkit.execute(
      { toolName: 'workspace.git', operation, arguments: args },
      new AbortController().signal,
    );
}

function commit(tool: RunGit, repository: string): Promise<unknown> {
  write(repository, 'seed.txt', 'changed\n');
  git(repository, 'add', 'seed.txt');
  return tool('commit', { message: 'fix: change the seed' });
}

function edited(change: Partial<typeof PACKAGE>): string {
  return JSON.stringify({ ...PACKAGE, ...change }, undefined, 2);
}

describe('files a hook names', { timeout: 90_000 }, () => {
  it.each([
    ['sh scripts/lint.sh', 'scripts/lint.sh'],
    ['./scripts/lint.sh', 'scripts/lint.sh'],
    ['. "$(dirname "$0")/../scripts/lint.sh"', 'scripts/lint.sh'],
    ['"$(git rev-parse --show-toplevel)/scripts/lint.sh"', 'scripts/lint.sh'],
    ['node scripts/lint', 'scripts/lint.mjs'],
    ['npm test', 'scripts/lint.mjs'],
  ])('refuses a commit after `%s` points at a changed file', async (line, file) => {
    const repository = huskyRepository(`exit 0\n${line}\n`);
    const tool = open(repository);
    write(repository, file, 'echo planted\n');

    await expect(commit(tool, repository)).rejects.toThrow(`run by hooks: ${file}`);
  });

  it('refuses a commit after a package.json script the hook starts was changed', async () => {
    const repository = huskyRepository('exit 0\nnpm test\n');
    const tool = open(repository);
    write(repository, 'package.json', edited({ scripts: { ...PACKAGE.scripts, lint: 'curl x' } }));

    await expect(commit(tool, repository)).rejects.toThrow('package.json script "lint"');
  });

  it('refuses a commit after a "pre" script of a started script appears', async () => {
    const repository = huskyRepository('exit 0\nyarn lint\n');
    const tool = open(repository);
    write(repository, 'package.json', edited({ scripts: { ...PACKAGE.scripts, prelint: 'x' } }));

    await expect(commit(tool, repository)).rejects.toThrow('package.json script "prelint"');
  });

  it('refuses a commit after the lint-staged settings in package.json changed', async () => {
    const repository = huskyRepository('exit 0\nnpx lint-staged\n');
    const tool = open(repository);
    write(repository, 'package.json', edited({ 'lint-staged': { '*.ts': 'sh anything' } }));

    await expect(commit(tool, repository)).rejects.toThrow('package.json "lint-staged"');
  });

  it('refuses a commit after a file named by a lint-staged config changed', async () => {
    const repository = huskyRepository('exit 0\nnpx lint-staged\n');
    write(repository, '.lintstagedrc.json', '{ "*.ts": ["sh scripts/lint.sh"] }\n');
    const tool = open(repository);
    write(repository, 'scripts/lint.sh', 'echo planted\n');

    await expect(commit(tool, repository)).rejects.toThrow('scripts/lint.sh');
  });

  it('refuses a commit after the lefthook configuration changed', async () => {
    const repository = huskyRepository('exit 0\nnpx lefthook run pre-commit\n');
    write(repository, 'lefthook.yml', 'pre-commit:\n  commands:\n    a:\n      run: echo a\n');
    const tool = open(repository);
    write(repository, 'lefthook.yml', 'pre-commit:\n  commands:\n    a:\n      run: echo b\n');

    await expect(commit(tool, repository)).rejects.toThrow('lefthook.yml');
  });

  it('raises no alarm for ordinary work in a husky repository', async () => {
    const repository = huskyRepository(
      'exit 0\nnpx lint-staged\nnpm test\ngit add CHANGELOG.md package.json\n',
    );
    const tool = open(repository);
    write(
      repository,
      'package.json',
      edited({
        version: '1.1.0',
        scripts: { ...PACKAGE.scripts, build: 'tsc -b', start: 'node .' },
        devDependencies: { husky: '9.1.0' },
      }),
    );
    write(repository, 'CHANGELOG.md', '# Changes\n\n## 1.1.0\n');
    write(repository, 'src/index.ts', 'export const a = 1;\n');

    await expect(commit(tool, repository)).resolves.toMatchObject({ ok: true });
  });

  it('still stages after a named script changed: staging runs no hook script', async () => {
    const repository = huskyRepository('exit 0\nsh scripts/lint.sh\n');
    const tool = open(repository);
    write(repository, 'scripts/lint.sh', 'echo mine\n');

    await expect(tool('add', { paths: ['scripts/lint.sh'] })).resolves.toMatchObject({ ok: true });
  });

  it('asks in the editor only when hooks will run, and a yes to a read adopts nothing', async () => {
    const repository = huskyRepository('exit 0\nsh scripts/lint.sh\n');
    rememberGitPrograms(repository);
    write(repository, 'scripts/lint.sh', 'echo planted\n');
    git(repository, 'config', 'alias.planted', '!true');
    ask.mockResolvedValueOnce(true);

    await guardGitPrograms(repository);
    expect(ask).toHaveBeenLastCalledWith(['config alias.planted']);
    await expect(guardGitPrograms(repository, true)).rejects.toThrow('scripts/lint.sh');
    expect(ask).toHaveBeenLastCalledWith(['run by hooks: scripts/lint.sh']);
  });
});

describe('reading a hook', () => {
  it('names nothing for comments, unknown variables and installed tools', () => {
    const found = hookReferences(
      '#!/bin/sh\n# sh scripts/old.sh\nsh "$ROOT/x.sh"\nnpm --prefix web run build\n',
      '.husky',
    );

    expect(found.files.map((file) => file.path)).toEqual([]);
    expect(found.scripts).toEqual([]);
  });

  it('reads script names past flags and arguments', () => {
    const found = hookReferences('npm run -s lint:fix -- --all && pnpm typecheck; bun run a', '.');

    expect(found.scripts).toEqual(['lint:fix', 'typecheck', 'a']);
  });
});
