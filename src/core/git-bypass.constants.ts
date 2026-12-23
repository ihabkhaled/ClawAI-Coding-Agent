/** Arguments that hold prose, paths or names. "docs: explain --no-verify" is a legitimate message. */
export const GIT_TEXT_ARGUMENTS: ReadonlySet<string> = new Set([
  'operation',
  'message',
  'body',
  'trailers',
  'path',
  'paths',
  'branch',
  'baseBranch',
  'startPoint',
  'name',
  'ref',
  'refspec',
  'target',
  'remote',
  'rootKey',
  'newRootKey',
  'worktreeRootKey',
  'forceWithLease',
]);

/** Argument names, letters only and lower case, that ask for hooks to be skipped or replaced. */
export const GIT_SKIP_HOOK_NAMES: ReadonlySet<string> = new Set([
  'noverify',
  'nohooks',
  'skiphook',
  'skiphooks',
  'bypasshooks',
  'disablehooks',
  'hookspath',
  'corehookspath',
  'huskyskiphooks',
]);

/** Argument names that ask for the same when switched off, as in `HUSKY=0`. */
export const GIT_RUN_HOOK_NAMES: ReadonlySet<string> = new Set([
  'verify',
  'hooks',
  'runhooks',
  'husky',
  'lefthook',
]);

/**
 * The same requests written as a flag, a config pair or an assignment. Git
 * accepts a shortened long flag, so `--no-veri` counts.
 */
export const GIT_BYPASS_TEXT: readonly RegExp[] = [
  /(?:^|\s)--no-veri?f?y?(?![\w-])/iu,
  /(?:^|\s)--no-gpg-sign(?![\w-])/iu,
  /core\.hookspath/iu,
  /\bhusky\s*=\s*["']?(?:0|false)/iu,
  /\bhusky_skip_hooks\s*=\s*["']?[^\s"'0]/iu,
  /\blefthook\s*=\s*["']?(?:0|false)/iu,
  /(?:^|\s)SKIP\s*=/u,
];

/** `-n` is `--no-verify` for `git commit` only, alone or in a cluster such as `-an`. */
export const GIT_COMMIT_SHORT_BYPASS = /(?:^|\s)-[a-z]*n[a-z]*(?=\s|$)/iu;

/** Nesting past this is not something a git call carries; it is refused, not walked. */
export const GIT_BYPASS_MAX_DEPTH = 6;
