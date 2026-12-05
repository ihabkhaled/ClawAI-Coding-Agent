import * as vscode from 'vscode';

import extensionPackage from '../../package.json';
import { LoopbackAuthorizationServer } from '../core/loopback-authorization';
import { MAX_MCP_CONFIG_BYTES, MCP_WORKSPACE_CONFIG_SEGMENTS } from '../core/mcp/mcp.constants';
import { connectMcpServer } from '../infrastructure/mcp/mcp-connection-factory';
import { describeMcpLaunch } from '../infrastructure/mcp/mcp-launch-description';
import { McpToolExecutor, mcpToolDefinition } from '../infrastructure/mcp-tool-executor';
import { pinnedFetch } from '../sdk/pinned-fetch';

import { ConfigurationService } from './configuration-service';
import { McpOAuthService } from './mcp-oauth-service';
import { McpServerRegistry } from './mcp-server-registry';
import { ProjectPolicyService } from './project-policy-service';
import { pluginMcpConfig, workspacePluginStore } from './workspace-plugins';

import type { ExtensionState } from '../core/extension-state';
import type { McpServerOrigin } from '../core/mcp/mcp.types';
import type { McpLaunchLabels } from '../infrastructure/mcp/mcp-launch-description.types';
import type { McpToolRegistration } from './mcp-registration.types';
import type { WorkspaceScopeService } from './workspace-scope-service';

function workspaceRoot(scope: WorkspaceScopeService): vscode.Uri | undefined {
  try {
    return scope.selectedFolder().uri;
  } catch {
    return undefined;
  }
}

async function readWorkspaceConfig(scope: WorkspaceScopeService): Promise<unknown> {
  const root = workspaceRoot(scope);
  if (root === undefined) return undefined;
  let bytes: Uint8Array;
  try {
    bytes = await vscode.workspace.fs.readFile(
      vscode.Uri.joinPath(root, ...MCP_WORKSPACE_CONFIG_SEGMENTS),
    );
  } catch (error: unknown) {
    if (error instanceof vscode.FileSystemError && error.code === 'FileNotFound') return undefined;
    throw error;
  }
  if (bytes.byteLength > MAX_MCP_CONFIG_BYTES) throw new Error('.clawai/mcp.json is too large');
  const parsed: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  return parsed;
}

function originName(origin: McpServerOrigin): string {
  if (origin === 'user') return vscode.l10n.t('your user settings');
  if (origin === 'plugin') return vscode.l10n.t('a plugin');
  return vscode.l10n.t('.clawai/mcp.json in this workspace');
}

function launchLabels(): McpLaunchLabels {
  return {
    origin: (origin) => vscode.l10n.t('Declared in: {0}', originName(origin)),
    command: (value) => vscode.l10n.t('Command: {0}', value),
    args: (value) => vscode.l10n.t('Arguments: {0}', value),
    cwd: (value) => vscode.l10n.t('Working folder: {0}', value),
    env: (names) => vscode.l10n.t('Environment variables (values hidden): {0}', names),
    url: (value) => vscode.l10n.t('Address: {0}', value),
    headers: (names) => vscode.l10n.t('Headers (values hidden): {0}', names),
    unavailable: (reason) => vscode.l10n.t('This server cannot be started: {0}', reason),
  };
}

/**
 * Builds the `runtime.mcp` tool and ties its connections to the extension's
 * lifetime: every server process is closed when the extension deactivates.
 */
export function mcpToolRegistration(
  context: vscode.ExtensionContext,
  scope: WorkspaceScopeService,
  state: ExtensionState,
  configuration: ConfigurationService = new ConfigurationService(),
): McpToolRegistration {
  const oauth = new McpOAuthService({
    secrets: context.secrets,
    callbacks: {
      open: (callbackState) =>
        LoopbackAuthorizationServer.open(callbackState, undefined, (message) =>
          vscode.l10n.t(message),
        ),
    },
    openBrowser: async (url) => vscode.env.openExternal(vscode.Uri.parse(url, true)),
    resolveCallbackUri: async (url) =>
      (await vscode.env.asExternalUri(vscode.Uri.parse(url, true))).toString(true),
    fetch: pinnedFetch,
    now: () => Date.now(),
  });
  const policies = new ProjectPolicyService(scope);
  const plugins = workspacePluginStore(context.globalStorageUri, () => workspaceRoot(scope));
  const registry = new McpServerRegistry({
    userConfig: () => configuration.mcpServers(),
    workspaceConfig: () => readWorkspaceConfig(scope),
    projectPolicy: async () => (await policies.load()).mcpServers,
    organizationPolicy: () => state.snapshot.organizationPolicy?.mcpServers,
    pluginConfig: () => pluginMcpConfig(plugins),
    workspaceTrusted: () => vscode.workspace.isTrusted,
    connect: (server, signal) =>
      connectMcpServer(
        server,
        {
          clientVersion: extensionPackage.version,
          workspaceRoot: () => workspaceRoot(scope)?.fsPath,
          tokens: (http) => oauth.tokenProvider(http),
        },
        signal,
      ),
  });
  context.subscriptions.push({
    dispose: () => {
      registry.dispose();
    },
  });
  const executor = new McpToolExecutor(
    registry,
    (server) => describeMcpLaunch(server, workspaceRoot(scope)?.fsPath, launchLabels()),
    (reason) => launchLabels().unavailable(reason),
  );
  return {
    definition: mcpToolDefinition,
    executor,
    approvalDetail: (invocation) => executor.approvalDetail(invocation),
  };
}
