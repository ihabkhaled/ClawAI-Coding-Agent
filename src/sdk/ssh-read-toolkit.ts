import path from 'node:path';

import { SSH_READ_HOSTS_OPERATION, SSH_READ_TOOL_NAME } from '../core/ssh-read.constants';
import { SshReadToolExecutor } from '../infrastructure/ssh-read-tool-executor';
import {
  SSH_READ_INPUT_SCHEMA,
  SSH_READ_TOOL_DESCRIPTION,
} from '../infrastructure/ssh-read-tool.constants';

import { optInToolkit } from './opt-in-toolkit';
import { SSH_READ_TOOL_OPERATIONS } from './ssh-read-toolkit.constants';

import type { SshReadToolOptions } from '../infrastructure/ssh-read.types';
import type { AgentToolkit } from './agent-sdk.types';
import type { AgentPermissions } from './workspace-toolkit.types';

/**
 * `ssh.read` for the command line and the SDK: the editor's own executor, so
 * the fixed commands, the pinned host keys and the inventory in the user's home
 * are the same. `roots` are every folder a repository controls in this run
 * (a sub-agent's includes its parents'): the inventory and the key files are
 * refused inside any of them. With no approver only `hosts`, which connects to
 * nothing, runs.
 */
export function sshReadToolkit(
  roots: readonly string[],
  permissions: AgentPermissions,
  options: Pick<SshReadToolOptions, 'homeDirectory' | 'run'> = {},
): AgentToolkit {
  const workspaceRoots = roots.map((root) => path.resolve(root));
  const executor = new SshReadToolExecutor({ ...options, workspaceRoots: () => workspaceRoots });
  return optInToolkit(
    {
      name: SSH_READ_TOOL_NAME,
      description: SSH_READ_TOOL_DESCRIPTION,
      operations: SSH_READ_TOOL_OPERATIONS,
      inputSchema: SSH_READ_INPUT_SCHEMA,
      runsUnasked: [SSH_READ_HOSTS_OPERATION],
      execute: async (operation, args, signal) => {
        const call = { toolName: SSH_READ_TOOL_NAME, operation, arguments: args };
        return (await executor.execute(call, signal)).structured;
      },
    },
    permissions,
  );
}
