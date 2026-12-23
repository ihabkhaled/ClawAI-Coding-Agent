/** Operations during which git may call the repository's own hooks. */
export const GIT_HOOK_OPERATIONS: ReadonlySet<string> = new Set([
  'commit',
  'merge',
  'rebase',
  'cherry-pick',
  'revert',
  'pull',
  'push',
]);
