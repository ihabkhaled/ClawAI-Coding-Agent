import {
  GIT_ATTACHED_SELECTOR,
  GIT_HARDENED_ENVIRONMENT,
  GIT_LFS_FILTER_VALUES,
  GIT_NEUTRALISING_CONFIG,
  GIT_READ_SAFETY_FLAGS,
  GIT_REFUSED_LONG_FLAGS,
  GIT_REFUSED_SHORT_FLAG,
  GIT_REPOSITORY_SCOPES,
  GIT_SEPARATE_VALUE_OPTIONS,
  GIT_SEPARATE_VALUE_SELECTORS,
  GIT_STRIPPED_ENVIRONMENT,
  GIT_WRITE_NEUTRALISING_CONFIG,
  PROGRAM_CONFIG_KEYS,
} from './git-hardening.constants';

import type { HardenedGitCommand } from './git-hardening.types';

/** True for `git`, `git.exe` and any path ending in them. */
export function isGitExecutable(executable: string): boolean {
  const name = (executable.split(/[\\/]/u).pop() ?? '').toLowerCase();
  return name === 'git' || name === 'git.exe';
}

/** True for the GitHub CLI, which runs git itself. */
export function isGhExecutable(executable: string): boolean {
  const name = (executable.split(/[\\/]/u).pop() ?? '').toLowerCase();
  return name === 'gh' || name === 'gh.exe';
}

/** The `-c key=value` pairs that stop a repository choosing what git runs. */
export function gitNeutralisingArguments(hooksPath: string): string[] {
  return [...GIT_NEUTRALISING_CONFIG, `core.hooksPath=${hooksPath}`].flatMap((pair) => [
    '-c',
    pair,
  ]);
}

/** Where the subcommand is: past every leading option and the value it takes. */
function subcommandIndex(args: readonly string[]): number {
  let index = 0;
  while (index < args.length && (args[index] ?? '').startsWith('-')) {
    const argument = args[index] ?? '';
    const separate =
      GIT_SEPARATE_VALUE_SELECTORS.includes(argument) ||
      GIT_SEPARATE_VALUE_OPTIONS.includes(argument);
    index += separate ? 2 : 1;
  }
  return index;
}

/** The git subcommand of an argument list, past the leading options. */
export function gitSubcommand(args: readonly string[]): string {
  return args[subcommandIndex(args)] ?? '';
}

/** The subcommand's read-safety flags, inserted straight after it. */
function withReadSafetyFlags(args: readonly string[]): string[] {
  const index = subcommandIndex(args);
  const extra = GIT_READ_SAFETY_FLAGS[args[index] ?? ''];
  if (extra === undefined) return [...args];
  return [...args.slice(0, index + 1), ...extra, ...args.slice(index + 1)];
}

/** Puts the neutralising config first, and read-safety flags after the subcommand. */
export function hardenedGitArguments(args: readonly string[], hooksPath: string): string[] {
  return [...gitNeutralisingArguments(hooksPath), ...withReadSafetyFlags(args)];
}

/**
 * The same hardening for a write the caller granted: hooks stay enabled so the
 * repository's pre-commit and commit-msg run. The keys `-c` can pin stay pinned;
 * filter, merge, gpg, credential and remote programs cannot be pinned without
 * overriding the user's own, so an untrusted repository that sets one is refused
 * before the write (`assertRepositoryConfigSafe`).
 */
export function hardenedGitWriteArguments(args: readonly string[]): string[] {
  const pinned = GIT_WRITE_NEUTRALISING_CONFIG.flatMap((pair) => ['-c', pair]);
  return [...pinned, ...withReadSafetyFlags(args)];
}

/** Drops every inherited variable that names a program, then pins the safe ones. */
export function hardenedGitEnvironment(
  base: Readonly<Record<string, string | undefined>>,
): Record<string, string> {
  const stripped = new Set(GIT_STRIPPED_ENVIRONMENT);
  const environment: Record<string, string> = {};
  for (const [key, value] of Object.entries(base)) {
    if (value !== undefined && !stripped.has(key.toUpperCase())) environment[key] = value;
  }
  return { ...environment, ...GIT_HARDENED_ENVIRONMENT };
}

/**
 * The one place a git invocation is made safe. Anything that is not git passes
 * through untouched, so callers can route every spawn here without branching.
 */
export function hardenGitCommand(
  executable: string,
  args: readonly string[],
  base: Readonly<Record<string, string | undefined>>,
  hooksPath: string,
): HardenedGitCommand {
  if (!isGitExecutable(executable)) {
    return { arguments: [...args], environment: { ...base } as Record<string, string> };
  }
  return {
    arguments: hardenedGitArguments(args, hooksPath),
    environment: hardenedGitEnvironment(base),
  };
}

/**
 * The leading options that choose which repository git reads, so the config
 * check asks about the same one the command will use.
 */
export function gitRepositorySelectors(args: readonly string[]): string[] {
  const selectors: string[] = [];
  const end = subcommandIndex(args);
  for (let index = 0; index < end; index += 1) {
    const argument = args[index] ?? '';
    if (GIT_SEPARATE_VALUE_SELECTORS.includes(argument)) {
      selectors.push(argument, args[index + 1] ?? '');
      index += 1;
    } else if (GIT_SEPARATE_VALUE_OPTIONS.includes(argument)) index += 1;
    else if (GIT_ATTACHED_SELECTOR.test(argument)) selectors.push(argument);
  }
  return selectors;
}

/**
 * The keys that would run a repository-chosen program, read from
 * `git config --list --includes --show-scope -z`. Git has already parsed the
 * files and followed their includes; only the repository's own scopes count.
 */
export function programConfigKeys(listing: string): string[] {
  const found = new Set<string>();
  for (const { key, value } of repositoryConfigEntries(listing)) {
    if (namesAProgram(key, value)) found.add(key);
  }
  return [...found];
}

/** The entries the repository itself controls; keys lower case. */
export function repositoryConfigEntries(listing: string): { key: string; value: string }[] {
  const fields = listing.split('\0');
  const found: { key: string; value: string }[] = [];
  for (let index = 0; index + 1 < fields.length; index += 2) {
    if (!GIT_REPOSITORY_SCOPES.includes(fields[index] ?? '')) continue;
    const entry = fields[index + 1] ?? '';
    const split = entry.indexOf('\n');
    const key = (split === -1 ? entry : entry.slice(0, split)).toLowerCase();
    found.push({ key, value: split === -1 ? '' : entry.slice(split + 1) });
  }
  return found;
}

/** True when git would run `value` of `key` as a program. */
export function namesAProgram(key: string, value: string): boolean {
  // An alias beginning with `!` is a shell line; any other alias is git again.
  if (key.startsWith('alias.')) return value.trimStart().startsWith('!');
  // git-lfs installs its own filter into repo config; only those exact lines pass.
  if (GIT_LFS_FILTER_VALUES.get(key)?.includes(value) === true) return false;
  return PROGRAM_CONFIG_KEYS.some((pattern) => pattern.test(key));
}

/**
 * Why a command-tool git argument list is refused, or undefined. The `-c` and
 * hooks neutralisation above stops a repository choosing a program; this stops
 * the caller doing it with a flag, writing a file with `--output`, pointing git
 * at another repository, or rewriting remote history with a force push. Nothing
 * after `--` is a flag. The git/git-write tools build their own arguments and
 * never reach this.
 */
export function gitCommandFlagProblem(args: readonly string[]): string | undefined {
  const end = args.indexOf('--');
  const flags = end === -1 ? args : args.slice(0, end);
  for (const arg of flags) {
    const name = arg.split('=')[0] ?? arg;
    if (GIT_REFUSED_LONG_FLAGS.includes(name)) return `git option "${name}" is not allowed`;
    if (GIT_REFUSED_SHORT_FLAG.test(arg)) return `git option "${arg.slice(0, 2)}" is not allowed`;
    if (/^\+[^+]/u.test(arg)) return 'a "+" refspec forces a push';
  }
  return undefined;
}
