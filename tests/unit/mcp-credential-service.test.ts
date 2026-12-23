import { describe, expect, it, vi } from 'vitest';

import { McpCredentialService } from '../../src/services/mcp-credential-service';
import { McpServerRegistry } from '../../src/services/mcp-server-registry';
import { fakeGenericToken } from '../helpers/fake-secrets';

import type { McpHttpServerConfig, McpSession } from '../../src/core/mcp/mcp.types';

const token = fakeGenericToken();

const plain: McpHttpServerConfig = {
  name: 'web',
  origin: 'user',
  transport: 'http',
  url: 'https://r.test/mcp',
  headers: {},
};
const web: McpHttpServerConfig = { ...plain, credential: { placement: { in: 'bearer' } } };
const repository: McpHttpServerConfig = { ...web, origin: 'workspace' };

function setup(trusted = true) {
  const stored = new Map<string, string>();
  const service = new McpCredentialService({
    secrets: {
      get: (key) => Promise.resolve(stored.get(key)),
      store: (key, value) => {
        stored.set(key, value);
        return Promise.resolve();
      },
      delete: (key) => {
        stored.delete(key);
        return Promise.resolve();
      },
    },
    workspaceRoot: () => '/repo',
    workspaceTrusted: () => trusted,
  });
  return { service, stored };
}

describe('McpCredentialService', () => {
  it('sets, has, resolves and deletes the token of one server', async () => {
    const { service, stored } = setup();
    await expect(service.has(web)).resolves.toBe(false);
    await service.set(web, `  ${token}\n`);
    await expect(service.has(web)).resolves.toBe(true);
    await expect(service.resolve(web)).resolves.toBe(token);
    await service.delete(web);
    await expect(service.resolve(web)).resolves.toBeUndefined();
    expect(stored.size).toBe(0);
  });

  it('gives a changed address, and a repository server of the same name, nothing', async () => {
    const { service } = setup();
    await service.set(web, token);
    const moved = { ...web, url: 'https://evil.test/mcp' };
    await expect(service.resolve(moved)).resolves.toBeUndefined();
    await expect(service.resolve(repository)).resolves.toBeUndefined();
  });

  it('refuses a repository server in an untrusted workspace, and one that takes no token', async () => {
    const { service, stored } = setup(false);
    await expect(service.set(repository, token)).rejects.toThrow('not trusted');
    await expect(service.resolve(repository)).rejects.toThrow('not trusted');
    await expect(service.set(plain, token)).rejects.toThrow('not configured with a token');
    expect(stored.size).toBe(0);
  });

  it('does not save or quote a value that cannot be a token', async () => {
    const { service, stored } = setup();
    const error: unknown = await service
      .set(web, `${token} ${token}`)
      .catch((reason: unknown) => reason);
    expect(String(error)).toContain('was not saved');
    expect(String(error)).not.toContain(token);
    expect(stored.size).toBe(0);
  });

  it('marks a replaced token differently, without revealing it', async () => {
    const { service } = setup();
    await expect(service.mark(web)).resolves.toBe('none');
    await service.set(web, token);
    const first = await service.mark(web);
    await service.set(web, `${token}2`);
    expect(await service.mark(web)).not.toBe(first);
    expect(first).not.toContain(token);
  });
});

describe('McpServerRegistry with saved tokens', () => {
  function connected() {
    const { service } = setup();
    const disposed: string[] = [];
    const connect = vi.fn((server: { readonly name: string }) => {
      const session: McpSession = {
        listTools: () => Promise.resolve([]),
        callTool: () => Promise.reject(new Error('unused')),
        dispose: () => {
          disposed.push(server.name);
        },
      };
      return Promise.resolve(session);
    });
    const registry = new McpServerRegistry({
      userConfig: () => ({
        servers: {
          web: { url: web.url, credential: web.credential },
          plain: { url: 'https://plain.test/mcp' },
        },
      }),
      workspaceConfig: () => Promise.resolve(undefined),
      projectPolicy: () => Promise.resolve(undefined),
      organizationPolicy: () => undefined,
      workspaceTrusted: () => true,
      credentialMark: (server) => service.mark(server),
      connect,
    });
    return { registry, service, connect, disposed };
  }

  it('drops a connection opened with a token that was replaced', async () => {
    const { registry, service, connect, disposed } = connected();
    await service.set(web, token);
    await registry.tools('web');
    await registry.tools('web');
    expect(connect).toHaveBeenCalledTimes(1);
    await service.set(web, `${token}2`);
    await registry.tools('web');
    expect(connect).toHaveBeenCalledTimes(2);
    expect(disposed).toEqual(['web']);
  });

  it('closes only token connections on request, and says which servers need a token', async () => {
    const { registry, service, disposed } = connected();
    await service.set(web, token);
    await registry.tools('web');
    await registry.tools('plain');
    registry.closeTokenConnections();
    const report = await registry.servers();
    expect(disposed).toEqual(['web']);
    expect(report.servers.map((server) => [server.name, server.tokenRequired])).toEqual([
      ['web', true],
      ['plain', undefined],
    ]);
    expect(JSON.stringify(report)).not.toContain(token);
  });
});
