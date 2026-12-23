/** The reviewer sees the whole call or none of it: a longer one is never cut, it goes to the person. */
export const AUTO_REVIEW_CALL_CHARACTERS = 24_000;

/** A person is asked when the reviewer has not answered by then. */
export const AUTO_REVIEW_TIMEOUT_MS = 45_000;

/** The longest answer worth parsing, and the longest reason accepted. */
export const AUTO_REVIEW_ANSWER_CHARACTERS = 4_000;
export const AUTO_REVIEW_REASON_CHARACTERS = 300;

/** This many blocks in a row, or in all since the person lifted the last pause, returns to asking. */
export const AUTO_REVIEW_MAX_CONSECUTIVE_BLOCKS = 3;
export const AUTO_REVIEW_MAX_TOTAL_BLOCKS = 10;

/** Blocked calls remembered, so the same call is not reviewed again until one answer is yes. */
export const AUTO_REVIEW_REMEMBERED_BLOCKS = 500;

/** How much of a command or path the list and the notices show. */
export const AUTO_REVIEW_TARGET_CHARACTERS = 160;

/**
 * The only policy answers that are ordinary mode questions. An allow-list on
 * purpose: an organization, project-rule, protected-path, R4 or future reason
 * is not in it, so it always reaches the person.
 */
export const AUTO_REVIEW_POLICY_CODES: ReadonlySet<string> = new Set([
  'AUTO_EDIT_SCOPE_EXCEEDED',
  'EXPLICIT_APPROVAL_REQUIRED',
  'EXTERNAL_EFFECT_APPROVAL_REQUIRED',
]);

/** Strict promises that a person answers every time, so it is not here; neither is Plan. */
export const AUTO_REVIEW_MODES: ReadonlySet<string> = new Set([
  'ASK',
  'AUTO_EDIT',
  'AUTONOMOUS_SCOPED',
]);

export const AUTO_REVIEW_EFFECTS: ReadonlySet<string> = new Set([
  'local-mutation',
  'read',
  'workspace-write',
]);

/**
 * The calls that may be reviewed at all. Everything else (scripts, processes,
 * MCP, browser, web, containers, databases, commits, pushes, deletes, SSH, any
 * new tool) is the person's to answer.
 */
export const AUTO_REVIEW_OPERATIONS: Readonly<Record<string, readonly string[]>> = {
  'workspace.command': ['run'],
  'workspace.files': [
    'binary-metadata',
    'copy',
    'create',
    'glob',
    'list',
    'mkdir',
    'patch',
    'read',
    'rename',
    'search',
    'stat',
    'update',
  ],
  'workspace.git': ['blame', 'branches', 'diff', 'log', 'stage', 'status', 'tags', 'unstage'],
  'workspace.intelligence': [
    'definition',
    'diagnostics',
    'hover',
    'implementations',
    'query',
    'references',
  ],
};

/** The steps a reviewed file transaction may contain. A delete inside one is still a delete. */
export const AUTO_REVIEW_FILE_STEPS: ReadonlySet<string> = new Set([
  'copy',
  'create',
  'mkdir',
  'patch',
  'rename',
  'update',
]);

/** Folders that are the person's own to change, beyond the list in `protected-paths.constants.ts`. */
export const AUTO_REVIEW_HUMAN_FOLDERS: ReadonlySet<string> = new Set([
  '.agents',
  '.github',
  '.idea',
  '.yarn',
  'node_modules',
]);

/** Files that decide what a build, test or install command runs, or what the agent is told. */
export const AUTO_REVIEW_HUMAN_FILES: ReadonlySet<string> = new Set([
  '.pnp.cjs',
  '.profile',
  'agents.md',
  'build.rs',
  'cargo.toml',
  'claude.md',
  'conftest.py',
  'directory.build.props',
  'directory.build.targets',
  'dockerfile',
  'go.mod',
  'justfile',
  'makefile',
  'package-lock.json',
  'package.json',
  'pnpm-lock.yaml',
  'pyproject.toml',
  'setup.cfg',
  'setup.py',
  'tox.ini',
  'yarn.lock',
]);

/** `.prettierrc.cjs`, `eslint.config.js`, `deploy.sh`: configuration a tool runs, and scripts. */
export const AUTO_REVIEW_HUMAN_FILE_PATTERN =
  /^\.[a-z-]+rc(?:\.[a-z0-9]+)?$|\.config\.[a-z]+$|\.(?:bat|cmd|code-workspace|csproj|ps1|sh)$/u;

/**
 * Programs an ordinary build or test step uses, with the first argument each
 * must have. `null` means the program does one job whatever its arguments are.
 */
export const AUTO_REVIEW_PROGRAMS: Readonly<Record<string, readonly string[] | null>> = {
  cargo: ['build', 'check', 'clippy', 'fmt', 'test'],
  dotnet: ['build', 'format', 'test'],
  eslint: null,
  go: ['build', 'fmt', 'test', 'vet'],
  jest: null,
  mocha: null,
  mypy: null,
  npm: ['run', 'run-script', 't', 'test'],
  pnpm: ['run', 't', 'test'],
  prettier: null,
  pytest: null,
  ruff: ['check', 'format'],
  tsc: null,
  vitest: null,
  yarn: ['run', 'test'],
};

/** Read-only programs, judged by the same table a remote command is. */
export const AUTO_REVIEW_READ_PROGRAMS: ReadonlySet<string> = new Set(['dir', 'git', 'ls', 'pwd']);

/** What the caller may say the command is for. */
export const AUTO_REVIEW_COMMAND_EFFECTS: ReadonlySet<string> = new Set(['build', 'read', 'test']);

/** Options that make a harmless program load or run something else. */
export const AUTO_REVIEW_UNSAFE_OPTION_PATTERN =
  /^-[cer]$|^--?[a-z0-9-]*(?:config|eval|exec|flags|import|loader|plugin|proxy|registry|reporter|require|resolver|runner|setup|shell|tool|transform)/iu;

/** Words that mean the step reaches past a build or a test. */
export const AUTO_REVIEW_RISKY_WORD_PATTERN =
  /(?:clean|delete|deploy|destroy|drop|install|login|migrat|payment|prune|publish|purge|push|release|remove|seed|upload)/iu;

/** An absolute, home, variable, parent or remote address: anything but a place in the workspace. */
export const AUTO_REVIEW_OUTSIDE_PATTERN =
  /^(?:[/\\~%]|[A-Za-z]:[\\/])|(?:^|[/\\])\.\.(?:[/\\]|$)|:\/\//u;
