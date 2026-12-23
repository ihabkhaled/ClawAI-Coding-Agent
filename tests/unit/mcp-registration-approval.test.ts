import { describe, expect, it, vi } from 'vitest';

import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';

const config = vi.hoisted((): { servers: Record<string, unknown> } => ({ servers: {} }));

vi.mock('vscode', () => ({
  workspace: { isTrusted: true, fs: { readFile: vi.fn() } },
  FileSystemError: class extends Error {},
  env: {},
  commands: { registerCommand: () => ({ dispose: () => undefined }) },
  l10n: { t: (message: string, value = '') => message.replace('{0}', value) },
}));
vi.mock('../../src/services/mcp-oauth-service', () => ({ McpOAuthService: vi.fn() }));
vi.mock('../../src/services/project-policy-service', () => ({
  ProjectPolicyService: vi.fn(function policy() {
    return { load: () => Promise.resolve({}) };
  }),
}));
vi.mock('../../src/services/workspace-plugins', () => ({
  workspacePluginStore: () => ({}),
  pluginMcpConfig: () => Promise.resolve({ servers: [], errors: [] }),
}));

const { mcpToolRegistration } = await import('../../src/services/mcp-registration');

const secrets = { onDidChange: () => ({ dispose: () => undefined }) };

function detail(server: string): Promise<string | undefined> {
  const registration = mcpToolRegistration(
    { subscriptions: [], secrets, globalStorageUri: {} } as never,
    {
      selectedFolder: () => {
        throw new Error('no folder');
      },
    } as never,
    { snapshot: {} } as never,
    { mcpServers: () => config } as never,
  );
  return registration.approvalDetail({
    invocationId: 'invocation:1',
    toolName: 'runtime.mcp',
    operation: 'tools',
    arguments: { server },
  } as unknown as ToolInvocation);
}

describe('mcpToolRegistration approval detail', () => {
  it('describes a stdio and an HTTP server in the host language', async () => {
    config.servers = {
      local: { command: process.execPath, args: ['s.js'] },
      web: { url: 'https://r.test/mcp' },
    };
    await expect(detail('local')).resolves.toContain(
      `Declared in: your user settings\nCommand: ${process.execPath}`,
    );
    await expect(detail('web')).resolves.toContain('Address: https://r.test/mcp');
  });

  it('says why a server cannot be shown', async () => {
    config.servers = {};
    await expect(detail('ghost')).resolves.toContain(
      'This server cannot be started: No MCP server',
    );
  });
});
