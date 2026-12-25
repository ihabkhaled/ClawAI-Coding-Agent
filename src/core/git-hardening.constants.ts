/**
 * Config keys that make git run a program named by the repository, not by us.
 * Every one is pinned on the command line, where `-c` outranks repo config.
 * `core.hooksPath` is added at run time because the null device is per-OS.
 */
export const GIT_NEUTRALISING_CONFIG: readonly string[] = [
  'core.fsmonitor=false',
  'core.pager=cat',
  'core.editor=true',
  'diff.external=',
  'protocol.ext.allow=never',
  'core.sshCommand=',
];

/** Environment git always gets: no prompt, no pager, no system config. */
export const GIT_HARDENED_ENVIRONMENT: Readonly<Record<string, string>> = {
  GIT_TERMINAL_PROMPT: '0',
  GIT_PAGER: 'cat',
  GIT_CONFIG_NOSYSTEM: '1',
};

/** Inherited variables that would name a program for git to run. */
export const GIT_STRIPPED_ENVIRONMENT: readonly string[] = [
  'GIT_EXTERNAL_DIFF',
  'GIT_SSH_COMMAND',
  'GIT_SSH',
  'GIT_ASKPASS',
  'GIT_EDITOR',
  'GIT_SEQUENCE_EDITOR',
  'GIT_PROXY_COMMAND',
  'GIT_CONFIG_GLOBAL',
  'GIT_CONFIG_COUNT',
  'GIT_CONFIG_PARAMETERS',
  'GIT_EXEC_PATH',
];

/** Flags that let a read run a diff or textconv program from the repo. */
export const GIT_READ_SAFETY_FLAGS: Readonly<Record<string, readonly string[]>> = {
  diff: ['--no-ext-diff', '--no-textconv'],
  show: ['--no-ext-diff', '--no-textconv'],
  log: ['--no-ext-diff', '--no-textconv'],
  blame: ['--no-textconv'],
};

/** The config scopes a repository controls; includes keep their file's scope. */
export const GIT_REPOSITORY_SCOPES: readonly string[] = ['local', 'worktree'];

/** Leading git options that choose the repository and take the next argument. */
export const GIT_SEPARATE_VALUE_SELECTORS: readonly string[] = ['-C', '--git-dir', '--work-tree'];

/** Other leading git options that take the next argument; skipped with it. */
export const GIT_SEPARATE_VALUE_OPTIONS: readonly string[] = [
  '-c',
  '--namespace',
  '--attr-source',
  '--super-prefix',
  '--config-env',
];

/** The same choice written as one argument. */
export const GIT_ATTACHED_SELECTOR = /^(?:--(?:git-dir|work-tree)=|--bare$)/u;

/** Inherited variables that choose the repository; the config check keeps them. */
export const GIT_REPOSITORY_VARIABLES: readonly string[] = [
  'GIT_DIR',
  'GIT_COMMON_DIR',
  'GIT_WORK_TREE',
  'GIT_CEILING_DIRECTORIES',
];

/** What `git lfs install` writes, and nothing else, per key. */
export const GIT_LFS_FILTER_VALUES: ReadonlyMap<string, readonly string[]> = new Map([
  ['filter.lfs.clean', ['git-lfs clean -- %f']],
  ['filter.lfs.smudge', ['git-lfs smudge -- %f', 'git-lfs smudge --skip -- %f']],
  ['filter.lfs.process', ['git-lfs filter-process', 'git-lfs filter-process --skip']],
]);

export const GIT_CONFIG_LIST_ARGUMENTS: readonly string[] = [
  'config',
  '--list',
  '--includes',
  '--show-scope',
  '-z',
];

/**
 * The hooks git runs on this machine during an operation an agent can ask for.
 * Server-side hooks of a local remote are covered by refusing that transport.
 * // invariant(protocol): git's own hook names.
 */
export const GIT_CLIENT_HOOK_NAMES: ReadonlySet<string> = new Set([
  'applypatch-msg',
  'pre-applypatch',
  'post-applypatch',
  'pre-commit',
  'pre-merge-commit',
  'prepare-commit-msg',
  'commit-msg',
  'post-commit',
  'pre-rebase',
  'post-checkout',
  'post-merge',
  'pre-push',
  'pre-auto-gc',
  'post-rewrite',
  'post-index-change',
  'reference-transaction',
]);

/**
 * The most files of a hooks folder one fingerprint reads. More is refused.
 * // invariant(security): a bound on reading a folder a command can fill.
 */
export const GIT_FINGERPRINT_MAX_FILES = 500;

/** Repository config that moves where hooks, or a remote's hooks, come from. */
export const GIT_REDIRECTING_CONFIG: readonly RegExp[] = [
  /^core\.hookspath$/u,
  /^url\..+\.(?:insteadof|pushinsteadof)$/u,
  /^core\.(?:sshcommand|fsmonitor)$/u,
  // Where git reads and writes the work tree: outside the workspace, if a command says so.
  /^core\.worktree$/u,
];

/** The snapshot entry naming which git directory the folder uses. */
export const GIT_DIRECTORY_ENTRY = 'git directory';

/** Snapshot entries a hook-less call cannot run: each of these keys is pinned on its command line. */
export const GIT_PINNED_ENTRY = /(?:^|: )config core\.(?:hookspath|fsmonitor|sshcommand)$/u;

/**
 * Config handed to the git that `gh` starts itself. Only the monitor program is pinned: pinning
 * the hooks too would skip a repository's checks when `gh` pushes.
 */
export const GH_GIT_PINNED_ENVIRONMENT: Readonly<Record<string, string>> = {
  GIT_CONFIG_COUNT: '1',
  GIT_CONFIG_KEY_0: 'core.fsmonitor',
  GIT_CONFIG_VALUE_0: 'false',
};

/** Bounds of each question the check asks git; a big index needs a big buffer. */
export const GIT_CHECK_TIMEOUT_MS = 15_000;
export const GIT_CHECK_MAX_BUFFER = 64 * 1024 * 1024;

/** How `ls-files --stage` marks a submodule, and the most one check will follow. */
export const GIT_SUBMODULE_MODE = '160000 ';
export const GIT_MAX_CHECKED_SUBMODULES = 100;

/**
 * Repo-local config keys (lower case) whose value is a program git would run
 * and that a `-c` override cannot pin. The pinned ones (fsmonitor, pager,
 * editor, hooksPath, diff.external, sshCommand) are neutralised, not refused.
 */
export const PROGRAM_CONFIG_KEYS: readonly RegExp[] = [
  /^core\.(?:gitproxy|askpass|alternaterefscommand)$/u,
  /^sequence\.editor$/u,
  /^gc\.recentobjectshook$/u,
  /^hook\..+\.command$/u,
  /^interactive\.difffilter$/u,
  /^(?:difftool|mergetool)\..+\.cmd$/u,
  /^trailer\..+\.(?:command|cmd)$/u,
  /^lfs\.(?:customtransfer\..+\.path|extension\..+\.(?:clean|smudge))$/u,
  /^diff\..+\.(?:textconv|command)$/u,
  /^filter\..+\.(?:clean|smudge|process)$/u,
  /^merge\..+\.driver$/u,
  /^credential\..*helper$/u,
  /^gpg\.(?:.+\.)?program$/u,
  /^gpg\.ssh\.defaultkeycommand$/u,
  /^(?:uploadpack|receivepack)\.(?:packobjectshook|uploadpack|receivepack)$/u,
  /^remote\..+\.(?:uploadpack|receivepack|vcs)$/u,
];

/**
 * The neutralising config for git that is allowed to run the repository's own
 * hooks. The same keys stay pinned; `core.hooksPath` is
 * left alone, and `core.sshCommand` is pinned to plain `ssh` because an empty
 * value would break every push over ssh.
 */
export const GIT_WRITE_NEUTRALISING_CONFIG: readonly string[] = [
  ...GIT_NEUTRALISING_CONFIG.filter((pair) => pair !== 'core.sshCommand='),
  'core.sshCommand=ssh',
];

/**
 * Long flags a command-tool git call may not carry: each one names a program git
 * runs, a file it writes, or a repository outside the workspace. Matched as
 * `--flag` or `--flag=value`.
 */
export const GIT_REFUSED_LONG_FLAGS: readonly string[] = [
  '--output',
  '--upload-pack',
  '--receive-pack',
  '--exec',
  '--exec-path',
  '--config-env',
  '--config',
  '--git-dir',
  '--work-tree',
  '--force',
  '--force-with-lease',
  '--force-if-includes',
  '--no-verify',
];

/** Short flags with the same effect: `-c key=value`, the attached `-ckey=value`, and `-f` (force). */
export const GIT_REFUSED_SHORT_FLAG = /^-(?:c|f$)/u;
