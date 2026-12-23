import path from 'node:path';

import { contractArgumentsSchema, runContractTool } from './contract-tool';
import {
  CONTRACT_TOOL_DESCRIPTION,
  CONTRACT_TOOL_NAME,
  CONTRACT_TOOL_OPERATIONS,
  CONTRACT_TOOL_PROPERTIES,
} from './contract-tool.constants';
import { optInToolkit } from './opt-in-toolkit';

import type { AgentToolkit } from './agent-sdk.types';
import type { AgentPermissions } from './workspace-toolkit.types';

/**
 * `workspace.contract` for the command line and the SDK. It reaches only the
 * hosts in `permissions.httpAllowHosts`, and sends GET and HEAD only, so with no
 * approver both operations run: the operator listed those hosts for this run.
 */
export function contractToolkit(
  workspaceRoot: string,
  permissions: AgentPermissions,
): AgentToolkit {
  const workspace = path.resolve(workspaceRoot);
  return optInToolkit(
    {
      name: CONTRACT_TOOL_NAME,
      description: CONTRACT_TOOL_DESCRIPTION,
      operations: CONTRACT_TOOL_OPERATIONS,
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: CONTRACT_TOOL_PROPERTIES,
        required: ['path'],
      },
      runsUnasked: Object.keys(CONTRACT_TOOL_OPERATIONS),
      execute: async (operation, args, signal) => {
        const input = contractArgumentsSchema.parse(args);
        return runContractTool(
          { operation, path: input.path, url: input.url },
          { workspace, httpAllowHosts: permissions.httpAllowHosts ?? [], signal },
        );
      },
    },
    permissions,
  );
}
