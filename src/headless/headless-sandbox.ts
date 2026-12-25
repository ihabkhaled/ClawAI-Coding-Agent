import { env } from 'node:process';

import { useGitProgramBaselines } from '../infrastructure/git-program-baseline';
import { createCommandSandbox } from '../sdk/command-confinement';

import { gitProgramFileStore } from './git-program-file-store';
import { headlessStateDirectory } from './headless-session-store';

import type {
  AgentCommandSandbox,
  AgentCommandSandboxOptions,
} from '../sdk/command-confinement.types';
import type { HeadlessIo } from './headless-args.types';

/**
 * The sandbox a run asked for, started before the agent, or the reason it
 * cannot be. What confines the run is always written to stderr, and that
 * matters most when the answer is nothing.
 */
export async function startHeadlessSandbox(
  options: AgentCommandSandboxOptions | undefined,
  io: Pick<HeadlessIo, 'stderr'>,
  create: typeof createCommandSandbox = createCommandSandbox,
): Promise<AgentCommandSandbox | string | undefined> {
  if (options === undefined) return undefined;
  try {
    const sandbox = await create(options);
    useGitProgramBaselines(gitProgramFileStore(headlessStateDirectory(env)));
    const { report } = sandbox;
    const warning = report.sandbox === 'none' ? 'WARNING: not sandboxed. ' : '';
    io.stderr(`[sandbox] ${warning}${report.detail}\n`);
    return sandbox;
  } catch (error) {
    return error instanceof Error ? `--sandbox: ${error.message}` : '--sandbox could not start.';
  }
}
