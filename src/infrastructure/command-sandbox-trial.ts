import { tmpdir } from 'node:os';

import { decideCommandSandbox } from '../core/command-sandbox';

import { runCommandSpec } from './bounded-command-runner';
import { realPath } from './command-sandbox-host-probe';

import type { CommandSandboxHost, CommandSandboxSettings } from '../core/command-sandbox.types';

const TRIAL_SETTINGS: CommandSandboxSettings = {
  mode: 'auto',
  dockerImage: '',
  allowNetwork: false,
  allowedHosts: [],
};

/**
 * Whether the operating system's own sandbox really starts a command here.
 *
 * Finding the helper is not enough: some Linux distributions install bubblewrap
 * and block the user namespaces it needs, and turning the sandbox on there would
 * make every command fail.
 */
export async function commandSandboxWorks(
  host: CommandSandboxHost,
  run: typeof runCommandSpec = runCommandSpec,
): Promise<boolean> {
  const decision = decideCommandSandbox(TRIAL_SETTINGS, host);
  if (decision.mechanism === 'none') return false;
  const directory = realPath(tmpdir());
  try {
    const result = await run(
      {
        executable: 'true',
        arguments: [],
        cwdRootKey: 'workspace-root',
        cwd: '.',
        environment: {},
        timeoutMs: 10_000,
        outputLimitBytes: 4_096,
        expectedEffect: 'read',
        targetId: 'target:workspace',
      },
      directory,
      undefined,
      {},
      { plan: { settings: TRIAL_SETTINGS, host, decision }, workspaceRoot: directory },
    );
    return result.exitCode === 0;
  } catch {
    return false;
  }
}
