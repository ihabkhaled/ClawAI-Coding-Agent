/** Names the git-ignored files a new worktree should get; same name and syntax other agents use. */
export const WORKTREE_INCLUDE_FILE = '.worktreeinclude';

/** Bounds of the include file and of what one worktree may be given. */
export const WORKTREE_INCLUDE_MAX_BYTES = 64 * 1024;
export const WORKTREE_COPY_MAX_FILES = 200;
export const WORKTREE_COPY_MAX_FILE_BYTES = 10 * 1024 * 1024;
export const WORKTREE_COPY_MAX_TOTAL_BYTES = 100 * 1024 * 1024;
/** Past this many matches the rest is reported as left out without being looked at. */
export const WORKTREE_COPY_MAX_CONSIDERED = 5_000;
export const WORKTREE_COPY_MAX_PATH_CHARACTERS = 1_000;

/** Never copied, whatever the include file says: git's own data and the agent's own folder. */
export const WORKTREE_NEVER_COPIED: ReadonlySet<string> = new Set(['.git', '.clawai']);

/** Folders whose whole content is treated as secret. */
export const WORKTREE_SECRET_FOLDERS: ReadonlySet<string> = new Set([
  '.aws',
  '.azure',
  '.docker',
  '.gnupg',
  '.kube',
  '.secrets',
  '.ssh',
]);

/** Key, certificate, password-store and state files, by ending. */
export const WORKTREE_SECRET_ENDINGS: readonly string[] = [
  '.env',
  '.pem',
  '.key',
  '.p8',
  '.p12',
  '.pfx',
  '.ppk',
  '.jks',
  '.keystore',
  '.kdbx',
  '.gpg',
  '.asc',
  '.tfvars',
  '.tfvars.json',
  '.tfstate',
];

/** Files that hold a login under an ordinary-looking name. */
export const WORKTREE_SECRET_NAMES: ReadonlySet<string> = new Set([
  '.envrc',
  '.dockercfg',
  '.git-credentials',
  '.htpasswd',
  '.pgpass',
  '.yarnrc.yml',
  '_netrc',
  'kubeconfig',
]);
export const WORKTREE_SECRET_NAME = /^\.?env[._-]|service[-_]?account/u;

/** A worktree with more entries than this is not cleaned automatically. */
export const WORKTREE_MAX_ENTRIES = 1_000_000;

/** Where a session worktree lives, inside the folder it was made from. */
export const SESSION_WORKTREE_FOLDER = ['.clawai', 'worktrees'] as const;
/** Where sub-agent worktrees live, inside the extension's own storage. */
export const SUB_AGENT_WORKTREE_FOLDER = 'agent-worktrees';
