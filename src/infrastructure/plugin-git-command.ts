import {
  GIT_CLONE_OUTPUT_BYTES,
  GIT_CLONE_TIMEOUT_MS,
} from '../core/plugin-git-marketplace.constants';

import { runCommandSpec } from './bounded-command-runner';

import type { CommandResult } from '../core/command-spec';

/**
 * git for a plugin marketplace, through the bounded command runner: no shell, an
 * allowlisted environment, a timeout and an output cap. Prompts are off, so a
 * private repository fails instead of waiting on a dialog nobody can see.
 */
export function runMarketplaceGit(
  args: readonly string[],
  base: string,
  environment: Readonly<Record<string, string>> = {},
): Promise<CommandResult> {
  return runCommandSpec(
    {
      executable: 'git',
      arguments: [...args],
      cwdRootKey: 'plugin-marketplaces',
      cwd: '.',
      environment: { GIT_TERMINAL_PROMPT: '0', ...environment },
      timeoutMs: GIT_CLONE_TIMEOUT_MS,
      outputLimitBytes: GIT_CLONE_OUTPUT_BYTES,
      expectedEffect: 'network',
      targetId: 'target:plugin-marketplace',
      elevation: false,
    },
    base,
  );
}
