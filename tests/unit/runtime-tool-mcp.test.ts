import { describe, expect, it, vi } from 'vitest';

import { MCP_CALL_TIMEOUT_MS, MCP_MAX_CALL_TIMEOUT_MS } from '../../src/core/mcp/mcp.constants';
import { McpToolExecutor, mcpToolDefinition } from '../../src/infrastructure/mcp-tool-executor';

import type { McpServerConfig } from '../../src/core/mcp/mcp.types';
import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';
import type { McpToolPort } from '../../src/infrastructure/mcp-tool-executor.types';

const epochs = { account: 1, workspace: 1, target: 1, policy: 1 };

function invocation(
  operation: string,
  args: Record<string, unknown> = {},
  id = 'invocation:mcp',
  toolName: string = mcpToolDefinition.name,
): ToolInvocation {
  return {
    schemaVersion: '2.0',
    invocationId: id,
    runId: 'runtime:mcp',
    turnId: 'turn:mcp',
    toolName,
    toolVersion: '2.0.0',
    operation,
    arguments: args,
    targetId: 'target:workspace',
    epochs,
    idempotencyKey: `idempotency:${id}`,
    requestedAt: '2026-09-09T12:00:00.000Z',
  } as ToolInvocation;
}

const config = (command: string): McpServerConfig =>
  ({ name: 'echo', transport: 'stdio', command, args: [] }) as unknown as McpServerConfig;

function fakePort(overrides: Partial<McpToolPort> = {}): McpToolPort {
  return {
    servers: vi.fn(async () => ({
      servers: [{ name: 'echo' }],
      refused: [{ name: 'bad', reason: 'policy' }],
      errors: ['one config error'],
    })),
    server: vi.fn(async () => config('node')),
    tools: vi.fn(async () => [{ name: 'say', description: 'Says', inputSchema: '{}' }]),
    call: vi.fn(async () => ({ text: 'hi', truncated: false, isError: false, omittedParts: [] })),
    ...overrides,
  } as unknown as McpToolPort;
}

describe('McpToolExecutor servers', () => {
  it('lists admitted servers with the refused ones and the config errors', async () => {
    const output = await new McpToolExecutor(fakePort()).execute(invocation('servers'));

    expect(output.structured).toEqual({
      servers: [{ name: 'echo' }],
      refused: [{ name: 'bad', reason: 'policy' }],
      errors: ['one config error'],
    });
  });

  it('refuses another tool name and an unknown operation', async () => {
    const executor = new McpToolExecutor(fakePort());

    await expect(executor.execute(invocation('servers', {}, 'i', 'workspace.web'))).rejects.toThrow(
      /Unknown MCP tool/u,
    );
    await expect(executor.execute(invocation('restart', { server: 'echo' }))).rejects.toThrow(
      /Unknown MCP operation/u,
    );
  });
});

describe('McpToolExecutor tools', () => {
  it('lists the named server tools, marked untrusted, passing the signal', async () => {
    const port = fakePort();
    const controller = new AbortController();

    const output = await new McpToolExecutor(port).execute(
      invocation('tools', { server: 'echo' }),
      controller.signal,
    );

    expect(port.tools).toHaveBeenCalledWith('echo', controller.signal, undefined);
    expect(output.structured).toEqual({
      server: 'echo',
      tools: [{ name: 'say', description: 'Says', inputSchema: '{}' }],
      untrusted: true,
    });
  });

  it('rejects a bad server name and extra arguments before reaching any server', async () => {
    const port = fakePort();
    const executor = new McpToolExecutor(port);

    await expect(executor.execute(invocation('tools', { server: '../etc' }))).rejects.toThrow();
    await expect(executor.execute(invocation('tools', {}))).rejects.toThrow();
    await expect(
      executor.execute(invocation('tools', { server: 'echo', extra: 1 })),
    ).rejects.toThrow();
    expect(port.tools).not.toHaveBeenCalled();
  });

  it('passes an unknown server failure from the registry on to the caller', async () => {
    const port = fakePort({
      tools: vi.fn(async () => {
        throw new Error('No MCP server named ghost');
      }),
    });

    await expect(
      new McpToolExecutor(port).execute(invocation('tools', { server: 'ghost' })),
    ).rejects.toThrow(/ghost/u);
  });
});

describe('McpToolExecutor call', () => {
  it('reaches the port with server, tool, arguments, default timeout and signal', async () => {
    const port = fakePort();
    const controller = new AbortController();

    const output = await new McpToolExecutor(port).execute(
      invocation('call', { server: 'echo', tool: 'say', arguments: { text: 'hi' } }),
      controller.signal,
    );

    expect(port.call).toHaveBeenCalledWith(
      'echo',
      'say',
      { text: 'hi' },
      MCP_CALL_TIMEOUT_MS,
      controller.signal,
      undefined,
    );
    expect(output.structured).toEqual({
      server: 'echo',
      tool: 'say',
      isError: false,
      text: 'hi',
      truncated: false,
      omittedParts: [],
      untrusted: true,
    });
  });

  it('defaults the arguments to an empty object and honours a given timeout', async () => {
    const port = fakePort();

    await new McpToolExecutor(port).execute(
      invocation('call', { server: 'echo', tool: 'say', timeoutMs: 5_000 }),
    );

    expect(port.call).toHaveBeenCalledWith('echo', 'say', {}, 5_000, undefined, undefined);
  });

  it('reports a truncated result and the parts it left out', async () => {
    const port = fakePort({
      call: vi.fn(async () => ({
        text: 'cut…',
        truncated: true,
        isError: true,
        omittedParts: ['image'],
      })),
    });

    const output = await new McpToolExecutor(port).execute(
      invocation('call', { server: 'echo', tool: 'say' }),
    );

    expect(output.structured).toMatchObject({
      truncated: true,
      isError: true,
      text: 'cut…',
      omittedParts: ['image'],
    });
  });

  it.each([
    ['missing tool', { server: 'echo' }],
    ['empty tool', { server: 'echo', tool: '' }],
    ['bad server name', { server: 'a b', tool: 'say' }],
    ['arguments not an object', { server: 'echo', tool: 'say', arguments: 'x' }],
    ['timeout under a second', { server: 'echo', tool: 'say', timeoutMs: 10 }],
    [
      'timeout over the maximum',
      { server: 'echo', tool: 'say', timeoutMs: MCP_MAX_CALL_TIMEOUT_MS + 1 },
    ],
    ['unknown field', { server: 'echo', tool: 'say', shell: true }],
  ])('refuses %s without calling the server', async (_label, args) => {
    const port = fakePort();

    await expect(new McpToolExecutor(port).execute(invocation('call', args))).rejects.toThrow();
    expect(port.call).not.toHaveBeenCalled();
  });

  it('lets a failing server call surface as an error', async () => {
    const port = fakePort({
      call: vi.fn(async () => {
        throw new Error('aborted');
      }),
    });

    await expect(
      new McpToolExecutor(port).execute(invocation('call', { server: 'echo', tool: 'say' })),
    ).rejects.toThrow('aborted');
  });
});

describe('McpToolExecutor approval binding', () => {
  it('hands the fingerprint shown on the approval card to the call', async () => {
    const port = fakePort();
    const executor = new McpToolExecutor(port, (server) => `launches ${server.name}`);
    const call = invocation('call', { server: 'echo', tool: 'say' }, 'invocation:a');

    const detail = await executor.approvalDetail(call);
    await executor.execute(call);

    expect(detail).toBe('launches echo');
    const approved = vi.mocked(port.call).mock.calls[0]?.[5];
    expect(approved).toMatch(/^[0-9a-f]{64}$/u);
  });

  it('shows nothing for servers, and binds an unreachable server to the unshown marker', async () => {
    const port = fakePort({
      server: vi.fn(async () => {
        throw new Error('No MCP server named ghost');
      }),
    });
    const executor = new McpToolExecutor(port, undefined, (reason) => `unavailable: ${reason}`);

    expect(await executor.approvalDetail(invocation('servers'))).toBeUndefined();
    const call = invocation('call', { server: 'ghost', tool: 'x' }, 'invocation:b');
    expect(await executor.approvalDetail(call)).toBe('unavailable: No MCP server named ghost');
    await executor.execute(call);
    expect(vi.mocked(port.call).mock.calls[0]?.[5]).toBe('unshown');
  });

  it('uses an approval once: a second call with the same id carries none', async () => {
    const port = fakePort();
    const executor = new McpToolExecutor(port);
    const call = invocation('call', { server: 'echo', tool: 'say' }, 'invocation:c');

    await executor.approvalDetail(call);
    await executor.execute(call);
    await executor.execute(call);

    expect(vi.mocked(port.call).mock.calls[0]?.[5]).toBeDefined();
    expect(vi.mocked(port.call).mock.calls[1]?.[5]).toBeUndefined();
  });
});
