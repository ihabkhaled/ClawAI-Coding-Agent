import { GitToolExecutor, gitToolDefinition } from '../infrastructure/git-tool-executor';

import { selectedFolderGuard } from './runtime-private-guard';

import type { RuntimeToolRegistration } from './runtime-tool-router';

/** The git tool, held to the private files of the selected folder. */
export function gitToolRegistration(
  git: ConstructorParameters<typeof GitToolExecutor>[0],
  scope: Parameters<typeof selectedFolderGuard>[0],
): RuntimeToolRegistration {
  return {
    definition: gitToolDefinition,
    executor: new GitToolExecutor(git, selectedFolderGuard(scope)),
  };
}
