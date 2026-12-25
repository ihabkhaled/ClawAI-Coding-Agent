/** Marks a fingerprint entry that matters only when git is about to run hooks. */
export const GIT_CALLED_BY_HOOKS_PREFIX = 'run by hooks: ';

/** Git subcommands during which hooks start the scripts they name. */
export const GIT_SCRIPT_RUNNING_SUBCOMMANDS: ReadonlySet<string> = new Set([
  'commit',
  'merge',
  'rebase',
  'cherry-pick',
  'revert',
  'pull',
  'push',
  'switch',
  'checkout',
  'am',
]);

/**
 * File names that are run, not only read. Data files a hook merely mentions
 * (package.json, a changelog) change in ordinary work and must not raise an alarm.
 */
export const HOOK_SCRIPT_EXTENSION =
  /\.(?:sh|bash|zsh|js|cjs|mjs|ts|cts|mts|py|rb|pl|ps1|cmd|bat|php)$/iu;

/** The ways a hook says "the folder I am in", and "the top of the work tree". */
export const HOOK_OWN_FOLDER = /\$\(\s*dirname\s+(?:--\s+)?["']?\$\{?0\}?["']?\s*\)|\$\{0%\/\*\}/gu;
export const HOOK_TOP_FOLDER = /\$\(\s*git\s+rev-parse\s+--show-toplevel\s*\)/gu;

export const PACKAGE_RUNNERS: ReadonlySet<string> = new Set(['npm', 'yarn', 'pnpm', 'bun']);

/** npm's short forms for running a script. */
export const NPM_SCRIPT_SHORTCUTS: ReadonlyMap<string, string> = new Map([
  ['test', 'test'],
  ['t', 'test'],
  ['start', 'start'],
  ['stop', 'stop'],
  ['restart', 'restart'],
]);

/** With one of these, the script belongs to another package.json: not followed. */
export const PACKAGE_ELSEWHERE_FLAGS =
  /^(?:-w|-C|--workspace|--workspaces|--prefix|--filter|--cwd|--dir)(?:=|$)/u;

/** The settings files lint-staged reads at the top of a repository. */
export const LINT_STAGED_CONFIG_FILES: readonly string[] = [
  '.lintstagedrc',
  ...['json', 'yaml', 'yml', 'js', 'cjs', 'mjs', 'ts'].map((ending) => `.lintstagedrc.${ending}`),
  ...['js', 'cjs', 'mjs', 'ts', 'cts', 'mts'].map((ending) => `lint-staged.config.${ending}`),
];

/** The settings files and script folders lefthook reads. */
export const LEFTHOOK_CONFIG_FILES: readonly string[] = [
  'lefthook',
  '.lefthook',
  'lefthook-local',
  '.lefthook-local',
].flatMap((name) => ['yml', 'yaml', 'json', 'toml'].map((ending) => `${name}.${ending}`));
export const LEFTHOOK_SCRIPT_FOLDERS: readonly string[] = ['.lefthook', '.lefthook-local'];
