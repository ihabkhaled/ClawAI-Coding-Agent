/**
 * The files a write to can later run code, or change what the agent itself may
 * do. A write to one always asks, in every mode. Names are lower case: they are
 * compared after folding. This list is code on purpose: nothing a repository or
 * a setting says can shorten it.
 */

/**
 * Folders, as consecutive path segments, at any depth. A path that stops inside
 * one (`.github`) counts too: renaming a prepared folder onto it, or putting a
 * link there, plants everything below it at once.
 */
export const PROTECTED_DIRECTORIES: readonly (readonly string[])[] = [
  ['.vscode'],
  ['.devcontainer'],
  ['.husky'],
  ['.githooks'],
  ['.git'],
  ['.github', 'workflows'],
  ['.github', 'actions'],
  ['.gitea', 'workflows'],
  ['.forgejo', 'workflows'],
  ['.gitlab'],
  ['.circleci'],
  ['.buildkite'],
  ['.woodpecker'],
  ['.yarn', 'releases'],
  ['.yarn', 'plugins'],
  ['.clawai'],
  ['.claude'],
  ['.cursor'],
];

/** Names protected at any depth. */
export const PROTECTED_NAMES: ReadonlySet<string> = new Set([
  '.mcp.json',
  '.gitconfig',
  '.gitmodules',
  '.gitattributes',
  '.npmrc',
  '.pnpmrc',
  '.pnpmfile.cjs',
  '.pnpmfile.mjs',
  'pnpmfile.js',
  'pnpm-workspace.yaml',
  'bunfig.toml',
  '.devcontainer.json',
  '.gitlab-ci.yml',
  '.travis.yml',
  '.drone.yml',
  '.woodpecker.yml',
  '.appveyor.yml',
  'appveyor.yml',
  'azure-pipelines.yml',
  'bitbucket-pipelines.yml',
  'jenkinsfile',
  '.pre-commit-config.yaml',
  '.envrc',
  // The lists of files an AI tool must not see: an agent that could edit one could open its own files.
  '.cursorignore',
  '.aiexclude',
  '.codeiumignore',
  '.clineignore',
  '.geminiignore',
]);

/** Names protected by how they start: `.yarnrc`, `.yarnrc.yml`, `lefthook-local.yml`. */
export const PROTECTED_NAME_PREFIXES: readonly string[] = [
  '.yarnrc',
  '.huskyrc',
  '.lintstagedrc',
  'lefthook.',
  '.lefthook.',
  'lefthook-local.',
  '.lefthook-local.',
];

/** Names protected by how they end: a workspace file holds settings and tasks. */
export const PROTECTED_NAME_SUFFIXES: readonly string[] = ['.code-workspace'];

/** A Windows 8.3 short name (`VSCODE~1`, `MCP~1.JSO`): the real name cannot be read from it. */
export const SHORT_NAME = /^[^.~]{1,7}~\d{1,6}(?:\.[^.]{0,3})?$/u;

/**
 * The short names that can stand for a protected name. Used for the words of a
 * command, where `HEAD~1` is an ordinary git revision. The second form is the
 * hashed one Windows uses after four names collide.
 */
export const PROTECTED_SHORT_NAME =
  /^(?:(?:vscode|devcon|husky|huskyr|githo|githoo|git|github|gitea|forgej|gitlab|circle|buildk|woodpe|yarn|yarnrc|clawai|claude|cursor|mcp|gitcon|gitmod|gitatt|npmrc|pnpmrc|pnpmfi|pnpm-w|bunfig|envrc|leftho|lintst|azure-|bitbuc|jenkin|pre-co|appvey|travis|drone)|[a-z]{1,2}[0-9a-f]{4})~\d{1,6}(?:\.[^.]{0,3})?$/u;

export const PROTECTED_PATH_MAX_EXTRA = 200;
export const PROTECTED_PATH_MAX_PATTERN_CHARS = 500;

/** The most protected targets one approval names, and the longest of them. */
export const PROTECTED_PATH_MAX_REPORTED = 50;
export const PROTECTED_PATH_REPORTED_CHARS = 500;

/** Past this many words a command's links are not resolved on disk; its words are still read. */
export const PROTECTED_COMMAND_MAX_RESOLVED = 2_000;

/** The manifest fields a package manager or a hook tool runs, or uses to decide what may run. */
export const PACKAGE_RUN_FIELDS: readonly string[] = [
  'scripts',
  'husky',
  'gitHooks',
  'pre-commit',
  'pre-push',
  'lint-staged',
  'simple-git-hooks',
  'packageManager',
  'pnpm',
  'trustedDependencies',
];

/** Tools that write below a protected folder without naming it in their arguments. */
export const IMPLIED_PROTECTED_PATHS: Readonly<Record<string, string>> = {
  'runtime.workflows.save': '.clawai/workflows',
  'runtime.workflows.save-template': '.clawai/workflows',
};

/** The only git tool operations that write the paths they name back to disk. */
export const GIT_OPERATIONS_WRITING_PATHS: readonly string[] = ['restore', 'revert', 'checkout'];

/** Programs that only read the files they name. Anything else naming a protected path asks. */
export const READ_ONLY_PROGRAMS: ReadonlySet<string> = new Set([
  'cat',
  'cmp',
  'diff',
  'dir',
  'grep',
  'head',
  'ls',
  'rg',
  'stat',
  'tail',
  'type',
  'wc',
]);

/** Git subcommands that leave the files they name as they are. */
export const READ_ONLY_GIT_SUBCOMMANDS: ReadonlySet<string> = new Set([
  'add',
  'blame',
  'cat-file',
  'commit',
  'diff',
  'grep',
  'log',
  'ls-files',
  'rev-parse',
  'show',
  'status',
]);

/** Programs that put new content where they are told; with these, naming package.json is a write to it. */
export const FILE_WRITING_PROGRAMS: ReadonlySet<string> = new Set([
  'copy',
  'cp',
  'dd',
  'ln',
  'move',
  'mv',
  'perl',
  'robocopy',
  'rsync',
  'sed',
  'tee',
  'xcopy',
]);

/** Commands that write protected configuration without naming the file: these words, in this order. */
export const PROTECTED_CONFIG_COMMANDS: readonly (readonly string[])[] = [
  ['git', 'config'],
  ['npm', 'config', 'set'],
  ['npm', 'config', 'delete'],
  ['npm', 'config', 'edit'],
  ['npm', 'config', 'fix'],
  ['npm', 'c', 'set'],
  ['npm', 'set'],
  ['npm', 'pkg', 'set'],
  ['npm', 'pkg', 'delete'],
  ['pnpm', 'config', 'set'],
  ['pnpm', 'config', 'delete'],
  ['pnpm', 'pkg', 'set'],
  ['yarn', 'config', 'set'],
  ['yarn', 'config', 'unset'],
  ['yarn', 'config', 'delete'],
  ['yarn', 'set', 'version'],
  ['yarn', 'plugin', 'import'],
  ['npx', 'husky'],
  ['husky', 'init'],
  ['husky', 'install'],
  ['husky', 'add'],
  ['husky', 'set'],
  ['lefthook', 'install'],
  ['pre-commit', 'install'],
];
