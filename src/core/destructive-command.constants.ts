/**
 * The words `destructive-command.ts` reads. A list of what is commonly destructive, not of
 * everything that can destroy: see the note there.
 */
export const DESTRUCTIVE_MAX_DEPTH = 6;
export const DESTRUCTIVE_MAX_CHARACTERS = 200_000;
/** Wrapper words looked past before the rest is assumed to hold a command. */
export const DESTRUCTIVE_MAX_SUFFIXES = 64;

/** Programs that are destructive or raise rights whatever their arguments are. */
export const ALWAYS_DESTRUCTIVE_PROGRAMS: ReadonlySet<string> = new Set([
  // Deleting.
  'rm',
  'unlink',
  'shred',
  'wipefs',
  'del',
  'erase',
  'ri',
  'rimraf',
  'srm',
  'sdelete',
  // Administrator rights and accounts.
  'sudo',
  'sudoedit',
  'doas',
  'su',
  'pkexec',
  'gsudo',
  'runas',
  'takeown',
  'userdel',
  'groupdel',
  'deluser',
  // Disks and power.
  'diskpart',
  'fdisk',
  'parted',
  'dropdb',
  'shutdown',
  'reboot',
  'poweroff',
  'halt',
  // PowerShell (`remove-*` is matched by its verb).
  'clear-content',
  'clear-disk',
  'clear-recyclebin',
  'format-volume',
  'initialize-disk',
  'stop-computer',
  'restart-computer',
  'set-executionpolicy',
]);

/** Words that only run what follows them. */
export const WRAPPER_PROGRAMS: ReadonlySet<string> = new Set([
  'env',
  'nohup',
  'nice',
  'ionice',
  'timeout',
  'stdbuf',
  'command',
  'builtin',
  'exec',
  'call',
  'start',
  'xargs',
  'setsid',
  'time',
  'watch',
  'busybox',
  'npx',
  'bunx',
  'docker',
  'podman',
  'docker-compose',
  'start-process',
]);

export const SHELL_KEYWORDS: ReadonlySet<string> = new Set([
  'then',
  'do',
  'else',
  'elif',
  'if',
  'while',
  'until',
  '!',
]);

export const POSIX_SHELLS: ReadonlySet<string> = new Set([
  'sh',
  'bash',
  'zsh',
  'dash',
  'ksh',
  'fish',
]);
export const POWERSHELLS: ReadonlySet<string> = new Set(['powershell', 'pwsh']);
/** Run their arguments as a script. */
export const EVALUATORS: ReadonlySet<string> = new Set([
  'eval',
  'iex',
  'invoke-expression',
  'invoke-command',
  'icm',
  'wsl',
  'ssh',
]);
export const INTERPRETERS = /^(?:python[0-9.]*|py|node|deno|bun|perl|ruby|php)$/u;
export const INTERPRETER_DELETES =
  /rmtree|rm_rf|rm_r\b|rmsync|unlinksync|rmdirsync|\bos\.(?:remove|unlink|rmdir)\b|\bunlink\s*\(|\.rm\s*\(/iu;
export const DATABASE_CLIENTS: ReadonlySet<string> = new Set([
  'psql',
  'mysql',
  'mariadb',
  'sqlite3',
  'sqlcmd',
  'mongosh',
  'mongo',
  'cockroach',
]);
export const DESTRUCTIVE_SQL =
  /\bdrop\s+(?:database|schema|table)\b|\btruncate\s+(?:table\s+)?[\w"`[]|\bdelete\s+from\b|\bdropdatabase\b|\.drop\s*\(/iu;

export const WINDOWS_RECURSE = /^(?:\/s|-r|-rf|-fr|-recurse|-rec)$/u;

/**
 * Per program, the arguments (lower-cased, joined by one space) that make a call
 * destructive. A pattern, so a row is data and not another branch.
 */
export const DESTRUCTIVE_ARGUMENTS: Readonly<Record<string, RegExp>> = {
  find: /(?:^| )-delete(?: |$)|(?:^| )-(?:exec|execdir|ok) (?:\S*\/)?(?:rm|shred|unlink)(?: |$)/u,
  format: /(?:^| )[a-z]:/u,
  dd: /(?:^| )of=/u,
  rsync: /(?:^| )--delete/u,
  robocopy: /(?:^| )\/(?:mir|purge)(?: |$)/u,
  reg: /^delete(?: |$)/u,
  sc: /^delete(?: |$)/u,
  net: /^(?:user|localgroup) .*\/(?:add|delete)/u,
  kubectl: /(?:^| )delete(?: |$)/u,
  terraform: /(?:^| )destroy(?: |$)|(?:^| )-destroy(?: |$)/u,
  'redis-cli': /(?:^| )flush(?:all|db)(?: |$)/u,
  aws: /^s3 (?:rm|rb)(?: |$)|^s3 sync .*--delete/u,
  gh: /^repo delete(?: |$)/u,
  'start-process': /-verb\s+runas/u,
  npm: /^unpublish(?: |$)/u,
  prisma: /^migrate reset(?: |$)|--force-reset|--accept-data-loss/u,
  docker:
    /(?:^| )(?:prune|volume rm|rm -f|rm --force)(?: |$)|(?:^| )down(?: .*)? (?:-v|--volumes)(?: |$)/u,
  podman: /(?:^| )(?:prune|volume rm|rm -f|rm --force)(?: |$)/u,
  'docker-compose': /(?:^| )down(?: .*)? (?:-v|--volumes)(?: |$)/u,
};

/** Git subcommands that throw work away, with the arguments that do (empty pattern: always). */
export const DESTRUCTIVE_GIT: Readonly<Record<string, RegExp>> = {
  rm: /(?:)/u,
  'filter-branch': /(?:)/u,
  'filter-repo': /(?:)/u,
  reset: /(?:^| )--(?:hard|merge|keep)(?: |$)/u,
  clean: /(?:^| )-(?:[a-z]*f[a-z]*|-force)(?: |$)/u,
  push: /(?:^| )(?:--force\S*|-[a-z]*f[a-z]*|--delete|-d|--mirror|--prune|\+\S+|:\S+)(?: |$)/u,
  checkout: /(?:^| )(?:-f|--force|--|\.)(?: |$)/u,
  switch: /(?:^| )(?:-f|--force|--discard-changes)(?: |$)/u,
  restore: /^(?!.*--staged).*\S|--worktree/u,
  branch: /(?:^| )(?:-d|--delete)(?: |$)/u,
  tag: /(?:^| )(?:-d|--delete)(?: |$)/u,
  stash: /^(?:drop|clear)(?: |$)/u,
  worktree: /^remove .*(?:-f|--force)(?: |$)/u,
  'update-ref': /(?:^| )-d(?: |$)/u,
};
