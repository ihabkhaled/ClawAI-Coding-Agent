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
  'del-cli',
  'srm',
  'sdelete',
  // Administrator rights and accounts.
  'sudo',
  'visudo',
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
  'saps',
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
/** `-Command` and every prefix of it, down to `-c`. */
export const POWERSHELL_COMMAND_FLAG = /^[-/]c(?:o(?:m(?:m(?:a(?:nd?)?)?)?)?)?$/iu;
/** PowerShell options whose next word is their value, not the script. */
export const POWERSHELL_VALUE_FLAGS = /^[-/](?:executionpolicy|ep|ex|windowstyle|w|version|v)$/iu;
/** Programs that can run another package's program. */
export const PACKAGE_RUNNERS: ReadonlySet<string> = new Set([
  'npm',
  'pnpm',
  'yarn',
  'bun',
  'uv',
  'poetry',
  'bundle',
]);
export const PACKAGE_SUBCOMMANDS: ReadonlySet<string> = new Set(['exec', 'dlx', 'x', 'run']);
/** Run by name without `exec`, as in `yarn rimraf`. */
export const PACKAGE_RUNNER_PROGRAMS: ReadonlySet<string> = new Set([
  'rimraf',
  'del-cli',
  'prisma',
]);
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
  /rmtree|rm_rf|rm_r\b|rmsync|unlinksync|rmdirsync|\bos\.(?:remove|unlink|rmdir)\b|\bunlink\s*\(|\.rm\s*\(|\bfile\.delete\b|\bunlink\s+['"$]|(?:system|subprocess\.\w+|exec(?:file)?(?:sync)?|spawn(?:sync)?)\s*\([^)]{0,200}\b(?:rm|rmdir|del)\b/iu;
/** An interpreter running a removal: `python -m pip uninstall`, `python manage.py flush`. */
export const INTERPRETER_REMOVALS =
  /(?:^| )-m pip[0-9.]* uninstall(?: |$)|manage\.py (?:flush|reset_db)(?: |$)/u;
/** `pip3` and `pip3.12` are `pip`. */
export const VERSIONED_PIP = /^pip[0-9.]+$/u;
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
  /\bdrop\s+(?:database|schema|table|view|index|user|role|column)\b|\bdeletemany\b|\btruncate\s+(?:table\s+)?[\w"`[]|\bdelete\s+from\b|\bdropdatabase\b|\.drop\s*\(/iu;

export const WINDOWS_RECURSE = /^(?:\/s|-rf|-fr|-r(?:e(?:c(?:u(?:r(?:se?)?)?)?)?)?)$/u;

/**
 * `down` with `-v` or `--volumes` after it. Anchored, so only the first `down` is followed to the
 * end: a text of thousands of them stays linear.
 */
const DOWN_WITH_VOLUMES = /^(?:(?!down(?: |$))[^ ]* )*down(?: [\s\S]*)? (?:-v|--volumes)(?: |$)/u;

/**
 * Per program, the arguments (lower-cased, joined by one space) that make a call
 * destructive. A pattern, so a row is data and not another branch.
 */
export const DESTRUCTIVE_ARGUMENTS: Readonly<Record<string, RegExp>> = {
  find: /(?:^| )-delete(?: |$)|(?:^| )-(?:exec|execdir|ok) (?:\S*\/)?(?:rm|shred|unlink)(?: |$)|(?:^| )-(?:exec|execdir|ok) (?:ba)?sh -c .*\b(?:rm|shred|unlink)\b/u,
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
  aws: /(?:^| )s3 (?:rm|rb)(?: |$)|(?:^| )s3 sync .*--delete|(?:^| )(?:terminate-instances|delete-[a-z-]+)(?: |$)/u,
  gcloud: /(?:^| )delete(?: |$)/u,
  az: /(?:^| )delete(?: |$)/u,
  gh: /^(?:repo|release) delete(?: |$)|^api .*(?:-x|--method)[= ]?delete(?: |$)/u,
  curl: /(?:^| )(?:-x|--request)[= ]?delete(?: |$)/u,
  helm: /(?:^| )(?:uninstall|delete)(?: |$)/u,
  tofu: /(?:^| )-?destroy(?: |$)/u,
  pulumi: /(?:^| )destroy(?: |$)/u,
  vssadmin: /^delete(?: |$)/u,
  wbadmin: /^delete(?: |$)/u,
  schtasks: /(?:^| )\/delete(?: |$)/u,
  cipher: /(?:^| )\/w(?::|$| )/u,
  crontab: /(?:^| )-r(?: |$)/u,
  mysqladmin: /(?:^| )drop(?: |$)/u,
  systemctl: /(?:^| )(?:poweroff|reboot|halt)(?: |$)/u,
  bcdedit: /(?:^| )\/(?:set|delete|deletevalue)(?: |$)/u,
  wevtutil: /^(?:cl|clear-log)(?: |$)/u,
  apt: /(?:^| )(?:remove|purge|autoremove)(?: |$)/u,
  'apt-get': /(?:^| )(?:remove|purge|autoremove)(?: |$)/u,
  yum: /(?:^| )(?:remove|erase)(?: |$)/u,
  dnf: /(?:^| )(?:remove|erase)(?: |$)/u,
  apk: /^del(?: |$)/u,
  brew: /^(?:uninstall|remove)(?: |$)/u,
  winget: /^(?:uninstall|remove)(?: |$)/u,
  choco: /^uninstall(?: |$)/u,
  'start-process': /-verb[: ]\s*runas/u,
  saps: /-verb[: ]\s*runas/u,
  // Package and extension removals. `(?:-\S+(?: [^-]\S*)? )*` skips options before the verb.
  npm: /^(?:-\S+(?: [^-]\S*)? )*(?:unpublish|uninstall|unlink|remove|rm|un|r|prune)(?: |$)/u,
  pnpm: /^(?:-\S+(?: [^-]\S*)? )*(?:store )?(?:remove|rm|uninstall|uni|un|unlink|prune)(?: |$)/u,
  yarn: /^(?:-\S+(?: [^-]\S*)? )*(?:global |workspace \S+ )?remove(?: |$)/u,
  bun: /^(?:-\S+(?: [^-]\S*)? )*(?:pm cache )?(?:remove|rm)(?: |$)/u,
  deno: /^(?:remove|uninstall)(?: |$)/u,
  pip: /^(?:-\S+(?: [^-]\S*)? )*uninstall(?: |$)/u,
  pipx: /^uninstall(?:-all)?(?: |$)/u,
  uv: /^(?:-\S+(?: [^-]\S*)? )*(?:(?:pip|tool|python) )?(?:remove|uninstall)(?: |$)/u,
  poetry: /^(?:env )?remove(?: |$)/u,
  conda: /^(?:env )?(?:remove|uninstall)(?: |$)/u,
  mamba: /^(?:env )?(?:remove|uninstall)(?: |$)/u,
  cargo: /^(?:-\S+ )*(?:remove|rm|uninstall)(?: |$)/u,
  gem: /^(?:uninstall|cleanup)(?: |$)/u,
  bundle: /^remove(?: |$)/u,
  composer: /^(?:global )?remove(?: |$)/u,
  dotnet: /^(?:remove|tool uninstall|workload uninstall|nuget delete|new uninstall)(?: |$)/u,
  flutter: /^pub (?:global )?(?:remove|deactivate)(?: |$)/u,
  dart: /^pub (?:global )?(?:remove|deactivate)(?: |$)/u,
  pacman: /(?:^| )(?:-r[a-z]*|--remove)(?: |$)/u,
  zypper: /(?:^| )(?:remove|rm)(?: |$)/u,
  snap: /^remove(?: |$)/u,
  flatpak: /^uninstall(?: |$)/u,
  scoop: /^uninstall(?: |$)/u,
  code: /(?:^| )--uninstall-extension(?:[= ]|$)/u,
  'code-insiders': /(?:^| )--uninstall-extension(?:[= ]|$)/u,
  // Hosted services and framework commands that throw data away.
  vercel: /(?:^| )(?:remove|rm)(?: |$)/u,
  netlify: /(?:^| )[a-z]+:(?:delete|unset)(?: |$)/u,
  firebase: /(?:^| )[a-z]+:(?:delete|remove)(?: |$)/u,
  supabase: /(?:^| )(?:db reset|(?:projects|functions) delete|secrets unset)(?: |$)/u,
  rails: /(?:^| )db:(?:drop|reset|purge|schema:load)(?: |$)/u,
  rake: /(?:^| )db:(?:drop|reset|purge|schema:load)(?: |$)/u,
  'manage.py': /^(?:flush|reset_db)(?: |$)/u,
  'django-admin': /^(?:flush|reset_db)(?: |$)/u,
  prisma: /^migrate reset(?: |$)|--force-reset|--accept-data-loss/u,
  docker: new RegExp(
    `(?:^| )(?:prune|volume rm|rmi|rm -f|rm --force)(?: |$)|${DOWN_WITH_VOLUMES.source}`,
    'u',
  ),
  podman: /(?:^| )(?:prune|volume rm|rmi|rm -f|rm --force)(?: |$)/u,
  'docker-compose': DOWN_WITH_VOLUMES,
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
  reflog: /^(?:expire|delete)(?: |$)/u,
  remote: /^(?:remove|rm)(?: |$)/u,
  'read-tree': /(?:^| )--reset(?: |$)/u,
  gc: /(?:^| )--prune(?:=|$| )/u,
};

/** Git forms where only the capital (or `--force`) overwrites; matched before lower-casing. */
export const DESTRUCTIVE_GIT_CASED: Readonly<Record<string, RegExp>> = {
  switch: /(?:^| )(?:-C|--force-create)(?: |$)/u,
  checkout: /(?:^| )-B(?: |$)/u,
  branch: /(?:^| )(?:-M|-f|--force)(?: |$)/u,
};
