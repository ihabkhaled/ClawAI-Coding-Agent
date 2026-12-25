import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { env } from 'node:process';

import {
  gitRepositorySelectors,
  hardenedGitArguments,
  hardenedGitEnvironment,
  hardenedGitWriteArguments,
  isGhExecutable,
  isGitExecutable,
  programConfigKeys,
} from '../core/git-hardening';
import {
  GH_GIT_PINNED_ENVIRONMENT,
  GIT_CHECK_MAX_BUFFER,
  GIT_CHECK_TIMEOUT_MS,
  GIT_CONFIG_LIST_ARGUMENTS,
  GIT_MAX_CHECKED_SUBMODULES,
  GIT_REPOSITORY_VARIABLES,
  GIT_SUBMODULE_MODE,
} from '../core/git-hardening.constants';
import { inheritedEnvironment } from '../core/inherited-environment';

import { trustedExecutable } from './spawn-from-path';

import type { HardenedGitCommand } from '../core/git-hardening.types';
import type { GitSpawnGate, RepositoryConfigListing } from './hardened-git.types';
import type { SpawnSyncReturns } from 'node:child_process';

let trustProbe: () => boolean = () => false;
let spawnGate: GitSpawnGate = () => undefined;

/**
 * Wired once at activation to `vscode.workspace.isTrusted`. Until then, and in
 * headless runs, a workspace is untrusted, which is the safe answer.
 */
export function setGitWorkspaceTrustProbe(probe: () => boolean): void {
  trustProbe = probe;
}

/**
 * Wired by the module that records what git could run before a confined command: it throws when
 * a call would run something a command may have planted. A setter, so the two do not import each other.
 */
export function setGitSpawnGate(gate: GitSpawnGate): void {
  spawnGate = gate;
}

/** The folder git works in once every leading `-C` is applied. */
export function gitFolder(cwd: string, selectors: readonly string[]): string {
  return selectors.reduce(
    (current, value, index) =>
      selectors[index - 1] === '-C' ? path.resolve(current, value) : current,
    cwd,
  );
}

/** The environment of the config check: ours, plus the caller's choice of repository. */
function configCheckEnvironment(
  base: Readonly<Record<string, string | undefined>>,
): Record<string, string> {
  const chosen: Record<string, string> = {};
  for (const name of GIT_REPOSITORY_VARIABLES) {
    const value = base[name];
    if (value !== undefined) chosen[name] = value;
  }
  return hardenedGitEnvironment({ ...inheritedEnvironment(env), ...chosen });
}

/**
 * Runs one question to git that starts no program: config, the top folder, or
 * the index. `core.fsmonitor` is pinned because reading the index would run it.
 */
export function askGit(
  cwd: string,
  args: readonly string[],
  base: Readonly<Record<string, string | undefined>>,
): SpawnSyncReturns<string> {
  const environment = configCheckEnvironment(base);
  return spawnSync(
    trustedExecutable('git', cwd, environment),
    ['--no-pager', '-c', 'core.fsmonitor=false', ...args],
    {
      cwd,
      env: environment,
      encoding: 'utf8',
      shell: false,
      windowsHide: true,
      timeout: GIT_CHECK_TIMEOUT_MS,
      maxBuffer: GIT_CHECK_MAX_BUFFER,
    },
  );
}

/** Anything but a clean answer is a refusal. */
function checkedOutput(finished: SpawnSyncReturns<string>): string {
  if (finished.status === 0) return finished.stdout;
  const reason = finished.error?.message ?? finished.stderr.trim();
  throw new Error(
    `Git was not run: this untrusted workspace's git config could not be checked (${reason}).`,
  );
}

/**
 * The work tree's top and the common git directory, asked in one process: every
 * git call is preceded by this check, and each process costs. Empty outside a
 * repository; a bare one has no top.
 */
function repositoryFolders(
  cwd: string,
  selectors: readonly string[],
  base: Readonly<Record<string, string | undefined>>,
): { readonly common: string; readonly top: string } {
  const asked = askGit(
    cwd,
    [...selectors, 'rev-parse', '--git-common-dir', '--show-toplevel'],
    base,
  );
  // Git prints in order, so a bare repository answers the first and then fails.
  const [common = '', top = ''] = asked.stdout.split('\n').map((line) => line.trim());
  return { common, top: asked.status === 0 ? top : '' };
}

/**
 * The checked-out submodules of the work tree at `cwd`: status and diff run git
 * inside each, under that repository's own config. No work tree, no submodules.
 */
function submoduleFolders(
  cwd: string,
  selectors: readonly string[],
  base: Readonly<Record<string, string | undefined>>,
  root: string,
): string[] {
  if (root.length === 0) return [];
  const staged = askGit(
    cwd,
    [...selectors, 'ls-files', '--stage', '--full-name', '-z', '--', ':/'],
    base,
  );
  return checkedOutput(staged)
    .split('\0')
    .filter((entry) => entry.startsWith(GIT_SUBMODULE_MODE))
    .map((entry) => path.resolve(root, entry.slice(entry.indexOf('\t') + 1)))
    .filter((folder) => existsSync(path.join(folder, '.git')));
}

/**
 * Every git directory kept under `modules/`, listed in the current index or
 * not: a `switch` with `submodule.recurse` runs git in one the check of the
 * checked-out submodules never sees.
 */
export function storedModuleDirectories(
  cwd: string,
  selectors: readonly string[],
  base: Readonly<Record<string, string | undefined>>,
  common = repositoryFolders(cwd, selectors, base).common,
): string[] {
  if (common.length === 0) return [];
  const pending = [path.resolve(gitFolder(cwd, selectors), common, 'modules')];
  const found: string[] = [];
  for (let index = 0; index < pending.length; index += 1) {
    if (index > GIT_MAX_CHECKED_SUBMODULES * 10) {
      throw new Error('Git was not run: too many submodules to check in an untrusted workspace.');
    }
    const directory = pending[index] ?? '';
    if (!existsSync(directory)) continue;
    // A git directory has a config; anything else only groups module names.
    const isRepository = existsSync(path.join(directory, 'config'));
    if (isRepository) found.push(directory);
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.isDirectory() && (!isRepository || entry.name === 'modules')) {
        pending.push(path.join(directory, entry.name));
      }
    }
  }
  return found;
}

/**
 * The config of the repository at `cwd` and of every submodule of it, as git itself reads them,
 * so includes, continuations and one-line sections cannot hide an entry.
 */
export function repositoryConfigListings(
  cwd: string,
  selectors: readonly string[],
  base: Readonly<Record<string, string | undefined>>,
): RepositoryConfigListing[] {
  const found: RepositoryConfigListing[] = [];
  const pending = [{ cwd, selectors, base }];
  const own = repositoryFolders(cwd, selectors, base);
  for (let index = 0; index < pending.length; index += 1) {
    if (index > GIT_MAX_CHECKED_SUBMODULES) {
      throw new Error('Git was not run: too many submodules to check in an untrusted workspace.');
    }
    const next = pending[index] ?? { cwd, selectors, base };
    const listing = askGit(next.cwd, [...next.selectors, ...GIT_CONFIG_LIST_ARGUMENTS], next.base);
    found.push({ folder: next.cwd, listing: checkedOutput(listing) });
    const { top } = index === 0 ? own : repositoryFolders(next.cwd, next.selectors, next.base);
    for (const folder of submoduleFolders(next.cwd, next.selectors, next.base, top)) {
      // A submodule is its own repository: the caller's choice does not apply.
      pending.push({ cwd: folder, selectors: [], base: {} });
    }
  }
  for (const directory of storedModuleDirectories(cwd, selectors, base, own.common)) {
    // The work tree is overridden: the one its config names may not exist.
    const named = [`--git-dir=${directory}`, `--work-tree=${cwd}`];
    const listing = askGit(cwd, [...named, ...GIT_CONFIG_LIST_ARGUMENTS], {});
    found.push({ folder: directory, listing: checkedOutput(listing) });
  }
  return found;
}

/** Every program key of the repository at `cwd` and of its submodules. */
function repositoryProgramKeys(
  cwd: string,
  selectors: readonly string[],
  base: Readonly<Record<string, string | undefined>>,
): string[] {
  const listings = repositoryConfigListings(cwd, selectors, base);
  return [...new Set(listings.flatMap(({ listing }) => programConfigKeys(listing)))];
}

/**
 * Refuses git in an untrusted workspace whose own config names a program git
 * would run and that a command-line override cannot pin.
 */
export function assertRepositoryConfigSafe(
  cwd: string,
  trusted: boolean = trustProbe(),
  args: readonly string[] = [],
  base: Readonly<Record<string, string | undefined>> = env,
): void {
  if (trusted) return;
  const keys = repositoryProgramKeys(cwd, gitRepositorySelectors(args), base);
  if (keys.length === 0) return;
  throw new Error(
    `Git was not run: this untrusted workspace's git config sets ${keys.join(', ')}, ` +
      'which would run a program from the repository. Trust the workspace to allow it.',
  );
}

/**
 * Every spawn of git or `gh` in this extension goes through here (or through
 * `runCommandSpec` / `runBoundedCommand`, which call it). Other executables
 * pass through unchanged. `gh` runs git itself, so it gets the same refusals.
 */
export function prepareGitSpawn(
  executable: string,
  args: readonly string[],
  cwd: string,
  base: Readonly<Record<string, string | undefined>>,
  gated = false,
): HardenedGitCommand {
  const git = isGitExecutable(executable);
  const gh = isGhExecutable(executable);
  if (git || gh) {
    const gitArguments = git ? args : [];
    assertRepositoryConfigSafe(cwd, trustProbe(), gitArguments, base);
    // `gated`: the caller has just put this call to `guardGitSpawn`, which may ask the person.
    if (!gated) {
      spawnGate(executable, gitArguments, gitFolder(cwd, gitRepositorySelectors(gitArguments)));
    }
  }
  if (!git) {
    const environment: Record<string, string> = {};
    for (const [key, value] of Object.entries(base))
      if (value !== undefined) environment[key] = value;
    return {
      arguments: [...args],
      environment: gh ? { ...environment, ...GH_GIT_PINNED_ENVIRONMENT } : environment,
    };
  }
  return {
    arguments: hardenedGitArguments(args, os.devNull),
    environment: hardenedGitEnvironment(base),
  };
}

/** The editor's hook-running git write; refused unless the user trusts the workspace. */
export function prepareHookedGitSpawn(
  args: readonly string[],
  base: Readonly<Record<string, string | undefined>>,
): HardenedGitCommand {
  return prepareTrustedGitWriteSpawn(args, base, trustProbe());
}

/**
 * Prepares a git write the caller explicitly granted: hooks run, program-naming
 * config stays pinned. Refuses outright unless the workspace is trusted, because
 * a write with hooks enabled runs whatever the repository's hooks contain.
 * Headless callers pass `true`: granting `git-write` is the trust decision for
 * hooks, not for programs the config names; those are still checked by the
 * caller with `assertRepositoryConfigSafe`.
 */
export function prepareTrustedGitWriteSpawn(
  args: readonly string[],
  base: Readonly<Record<string, string | undefined>>,
  trusted: boolean,
): HardenedGitCommand {
  if (!trusted) {
    throw new Error('Git write operations run repository hooks and need a trusted workspace.');
  }
  return {
    arguments: hardenedGitWriteArguments(args),
    environment: hardenedGitEnvironment(base),
  };
}
