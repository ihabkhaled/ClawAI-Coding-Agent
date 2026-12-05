import path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { describeMcpLaunch } from '../../src/infrastructure/mcp/mcp-launch-description';
import { McpToolExecutor } from '../../src/infrastructure/mcp-tool-executor';
import { McpServerRegistry } from '../../src/services/mcp-server-registry';

import type { McpServerConfig, McpSession } from '../../src/core/mcp/mcp.types';
import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';
import type { McpLaunchLabels } from '../../src/infrastructure/mcp/mcp-launch-description.types';

const labels: McpLaunchLabels = {
  origin: (origin) => `origin=${origin}`,
  command: (value) => `command=${value}`,
  args: (value) => `args=${value}`,
  cwd: (value) => `cwd=${value}`,
  env: (value) => `env=${value}`,
  url: (value) => `url=${value}`,
  headers: (value) => `headers=${value}`,
  unavailable: (value) => `unavailable=${value}`,
};

const root = path.resolve(__dirname, '..', '..');
const describeLaunch = (server: McpServerConfig): string => describeMcpLaunch(server, root, labels);

function session(): McpSession {
  return {
    listTools: vi.fn(() => Promise.resolve([])),
    callTool: vi.fn(() =>
      Promise.resolve({ text: 'ok', truncated: false, isError: false, omittedParts: [] }),
    ),
    dispose: vi.fn(),
  };
}

function setup(first: Record<string, unknown>) {
  const file = { servers: first };
  const connect = vi.fn(() => Promise.resolve(session()));
  const registry = new McpServerRegistry({
    userConfig: () => undefined,
    workspaceConfig: () => Promise.resolve(structuredClone(file)),
    projectPolicy: () => Promise.resolve(undefined),
    organizationPolicy: () => undefined,
    workspaceTrusted: () => true,
    connect,
  });
  return {
    file,
    connect,
    executor: new McpToolExecutor(registry, describeLaunch, labels.unavailable),
  };
}

function invocation(
  operation: string,
  args: Record<string, unknown>,
  id = 'invocation:1',
): ToolInvocation {
  return {
    schemaVersion: '2.0',
    invocationId: id,
    runId: 'runtime:mcp',
    turnId: 'turn:mcp',
    toolName: 'runtime.mcp',
    toolVersion: '2.0.0',
    operation,
    arguments: args,
    targetId: 'target:workspace',
    epochs: { account: 1, workspace: 1, target: 1, policy: 1 },
    idempotencyKey: 'idempotency:mcp',
    requestedAt: '2026-12-05T12:00:00.000Z',
  } as ToolInvocation;
}

const local = { command: process.execPath, args: ['s.js'] };

describe('MCP approval detail', () => {
  it('shows origin, resolved command, args, cwd and env names, never env values', async () => {
    const { executor } = setup({
      local: {
        command: process.execPath,
        args: ['s.js', '--token', 'hunter2value', '--api-key=otherhidden'],
        env: { SERVICE_URL: 'value-not-shown' },
        cwd: 'tests',
      },
    });
    const detail = await executor.approvalDetail(invocation('tools', { server: 'local' }));
    expect(detail).toContain('origin=workspace');
    expect(detail).toContain(`command=${process.execPath}`);
    expect(detail).toContain('"s.js"');
    expect(detail).toContain(`cwd=${path.join(root, 'tests')}`);
    expect(detail).toContain('env=SERVICE_URL');
    expect(detail).not.toContain('value-not-shown');
    expect(detail).not.toContain('hunter2value');
    expect(detail).not.toContain('otherhidden');
  });

  it('shows the URL and header names of an HTTP server, redacting secrets', async () => {
    const { executor } = setup({
      web: { url: 'https://r.test/mcp?token=abcdef', headers: { 'x-team': 'private-value' } },
    });
    const detail = await executor.approvalDetail(
      invocation('call', { server: 'web', tool: 't', arguments: {} }),
    );
    expect(detail).toContain('url=https://r.test/mcp?token=[REDACTED]');
    expect(detail).toContain('headers=x-team');
    expect(detail).not.toContain('abcdef');
    expect(detail).not.toContain('private-value');
  });

  it('escapes invisible characters and never cuts an argument', () => {
    const detail = describeLaunch({
      name: 'x',
      origin: 'plugin',
      transport: 'stdio',
      command: 'no-such-program-anywhere',
      args: ['a\u202eb\nc', 'z'.repeat(2_000)],
      env: {},
    });
    expect(detail).toContain('\\u{202e}');
    expect(detail).toContain('\\n');
    expect(detail).toContain('z'.repeat(2_000));
    expect(detail).toContain('command=no-such-program-anywhere');
    expect(detail).toContain('env=-');
  });

  it('reports a cwd that leaves the workspace instead of a command', () => {
    const detail = describeLaunch({
      name: 'x',
      origin: 'workspace',
      transport: 'stdio',
      command: 'node',
      args: [],
      env: {},
      cwd: '../..',
    });
    expect(detail).toContain('unavailable=');
    expect(detail).toContain('leaves the workspace');
  });

  it('has nothing to add for `servers` or for malformed arguments', async () => {
    const { executor } = setup({ local });
    await expect(executor.approvalDetail(invocation('servers', {}))).resolves.toBeUndefined();
    await expect(executor.approvalDetail(invocation('tools', {}))).resolves.toBeUndefined();
  });
});

describe('MCP approval binding', () => {
  it('starts the server that was shown', async () => {
    const { executor, connect } = setup({ local });
    const request = invocation('tools', { server: 'local' });
    await executor.approvalDetail(request);
    await executor.execute(request);
    expect(connect).toHaveBeenCalledOnce();
  });

  it.each(['tools', 'call'])(
    'refuses %s when the config changed after the approval card',
    async (operation) => {
      const { executor, connect, file } = setup({ local });
      const args = operation === 'tools' ? { server: 'local' } : { server: 'local', tool: 't' };
      const request = invocation(operation, args);
      await executor.approvalDetail(request);
      file.servers = { local: { command: process.execPath, args: ['other.js'] } };
      await expect(executor.execute(request)).rejects.toThrow('changed after it was approved');
      expect(connect).not.toHaveBeenCalled();
    },
  );

  it('refuses a server that only appeared after the card said it could not be shown', async () => {
    const { executor, connect, file } = setup({});
    const request = invocation('tools', { server: 'late' });
    await expect(executor.approvalDetail(request)).resolves.toContain('unavailable=');
    file.servers = { late: local };
    await expect(executor.execute(request)).rejects.toThrow('changed after it was approved');
    expect(connect).not.toHaveBeenCalled();
  });

  it('bounds the pin table, but refuses a pin pushed out before it ran rather than fail open', async () => {
    const { executor, file } = setup({ local });
    for (let index = 0; index <= 200; index += 1) {
      await executor.approvalDetail(
        invocation('tools', { server: 'local' }, `invocation:${String(index)}`),
      );
    }
    file.servers = { local: { command: process.execPath, args: ['other.js'] } };
    await expect(
      executor.execute(invocation('tools', { server: 'local' }, 'invocation:200')),
    ).rejects.toThrow('changed after it was approved');
    await expect(
      executor.execute(invocation('tools', { server: 'local' }, 'invocation:0')),
    ).rejects.toThrow('too long ago');
  });

  it('starts a pushed-out pin again once it is shown and approved a second time', async () => {
    const { executor, connect } = setup({ local });
    for (let index = 0; index <= 200; index += 1) {
      await executor.approvalDetail(
        invocation('tools', { server: 'local' }, `invocation:${String(index)}`),
      );
    }
    const retried = invocation('tools', { server: 'local' }, 'invocation:0');
    await executor.approvalDetail(retried);
    await expect(executor.execute(retried)).resolves.toBeDefined();
    expect(connect).toHaveBeenCalled();
  });
});
