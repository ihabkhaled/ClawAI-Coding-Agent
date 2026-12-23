import type { GitFailureKind, GitFailureRule } from './git-failure.types';

/** The end of the output is where a hook says what is wrong. */
export const GIT_FAILURE_MAX_LINES = 20;
export const GIT_FAILURE_MAX_CHARS = 1_000;

/** The rules below read git's English messages, whatever the user's language. */
export const GIT_MESSAGE_ENVIRONMENT: Readonly<Record<string, string>> = { LANGUAGE: 'en' };

const JOINING_OPERATIONS: readonly string[] = ['merge', 'rebase', 'pull', 'cherry-pick', 'revert'];

/** `git commit` prints this on stdout; a hook's own output always goes to stderr. */
export const GIT_NOTHING_TO_COMMIT =
  /nothing to commit|no changes added to commit|nothing added to commit/u;

/** Read in order; the first match wins. */
export const GIT_FAILURE_RULES: readonly GitFailureRule[] = [
  { kind: 'gate', operations: ['push'], pattern: /^ ! \[remote rejected\]/mu },
  { kind: 'non-fast-forward', operations: ['push'], pattern: /^ ! \[rejected\]/mu },
  {
    kind: 'conflict',
    operations: JOINING_OPERATIONS,
    pattern: /^CONFLICT \(|^Automatic merge failed|could not apply [0-9a-f]{7}/mu,
  },
  {
    kind: 'hook',
    operations: JOINING_OPERATIONS,
    pattern: /Not committing merge;|hook refused to rebase/u,
  },
  {
    kind: 'local-changes',
    operations: JOINING_OPERATIONS,
    pattern:
      /would be overwritten by|You have unstaged changes|index contains uncommitted changes/u,
  },
  {
    kind: 'non-fast-forward',
    operations: ['merge', 'pull'],
    pattern: /Not possible to fast-forward|Need to specify how to reconcile divergent/u,
  },
  {
    kind: 'missing-identity',
    pattern:
      /Please tell me who you are|empty ident name|unable to auto-detect email address|(?:Author|Committer) identity unknown/u,
  },
  {
    kind: 'authentication',
    pattern: /Authentication failed for|could not read (?:Username|Password)|Permission denied \(/u,
  },
];

/** A failed push that says the first and nothing of the second was stopped by pre-push. */
export const GIT_PUSH_REFUSED = /^error: failed to push some refs/mu;
export const GIT_PUSH_NOT_A_HOOK = /^error: (?:src refspec|dst ref|remote unpack)|^fatal: /mu;

export const GIT_FAILURE_FIXES: Readonly<Record<GitFailureKind, string>> = {
  hook:
    'A repository hook refused it. Read the last lines, fix what they report, stage the fix and retry. ' +
    'Never bypass the hook.',
  gate:
    'The remote refused it: a protected branch, a required check or a server-side hook. ' +
    'Fix what it reports, or push to a new branch and open a pull request. Never bypass the check.',
  'non-fast-forward':
    'The remote branch has commits this one does not. Fetch, bring them in with a pull, rebase or merge, ' +
    'run the checks again, then retry. Never force it.',
  'missing-identity':
    'Git does not know who is committing. Ask the user to set user.name and user.email in their git ' +
    'configuration, then retry. Do not invent an identity.',
  conflict:
    'Both sides changed the same lines. Read both versions of each conflicted file, change this branch ' +
    'so the two agree, commit that, then retry.',
  'local-changes':
    'Uncommitted changes are in the way. Commit or stash them first, then retry. Never discard them.',
  'nothing-to-commit': 'Nothing is staged. Stage the files that belong in the commit, then retry.',
  authentication:
    'The remote did not accept the credentials. Ask the user to sign in to it (for GitHub: gh auth login), ' +
    'then retry.',
  timeout:
    'It ran out of time and was stopped. A hook running a full test suite is the usual reason: run that ' +
    'check on its own to see what is slow, or allow a longer time limit where one is offered. ' +
    'Never bypass the hook.',
  unknown: 'Read the last lines for the reason, fix it, then retry.',
};
