import * as vscode from 'vscode';

import { parseMcpConfig } from '../core/mcp/mcp-config';
import { admitMcpServers, readMcpServerPolicy } from '../core/mcp/mcp-server-policy';

import { ProjectPolicyService } from './project-policy-service';

import type { WorkflowServers, WorkflowServersHost } from './platform-workflow-servers.types';

/**
 * The servers from the USER's own settings, under the organization and project
 * policies. Nothing is started.
 *
 * A server that only a repository file or a plugin declares is left out on
 * purpose: a cloned project could name its own server `jira`, and the picker
 * would show it as the user's platform.
 */
export async function workflowServers(host: WorkflowServersHost): Promise<WorkflowServers> {
  const config = parseMcpConfig(host.configuration.mcpServers(), 'user');
  if (config.errors.length > 0) {
    throw new Error(
      vscode.l10n.t('Your MCP server settings are not valid, so no platform can be used.'),
    );
  }
  const organization = readMcpServerPolicy(host.state.snapshot.organizationPolicy?.mcpServers);
  const project = (await new ProjectPolicyService(host.workspaceScope).load()).mcpServers;
  const { admitted, refused } = admitMcpServers(
    config.servers,
    {
      ...(organization === undefined ? {} : { organization }),
      ...(project === undefined ? {} : { project }),
    },
    vscode.workspace.isTrusted,
  );
  return {
    ready: new Set(admitted.map(({ name }) => name)),
    refused: new Set(refused.map(({ name }) => name)),
  };
}
