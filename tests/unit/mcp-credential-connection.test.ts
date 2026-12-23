import { homedir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  connectMcpServer,
  resolveStdioCwd,
} from '../../src/infrastructure/mcp/mcp-connection-factory';
import {
  McpTokenMissingError,
  McpTokenRefusedError,
} from '../../src/infrastructure/mcp/mcp-credential-errors';
import { describeMcpLaunch } from '../../src/infrastructure/mcp/mcp-launch-description';
import { fakeGenericToken } from '../helpers/fake-secrets';

import type {
  McpHttpServerConfig,
  McpServerConfig,
  McpSession,
  McpStdioServerConfig,
} from '../../src/core/mcp/mcp.types';
import type { McpConnectionDependencies } from '../../src/infrastructure/mcp/mcp-connection-factory.types';
import type { McpFetch } from '../../src/infrastructure/mcp/mcp-transport.types';

const token = fakeGenericToken(30);
const root = join(__dirname, '..', '..');

const anonymousWeb: McpHttpServerConfig = {
  name: 'web',
  origin: 'user',
  transport: 'http',
  url: 'https://r.test/mcp',
  headers: { 'X-Team': 'a' },
};
const web: McpHttpServerConfig = { ...anonymousWeb, credential: { placement: { in: 'bearer' } } };
const basicWeb: McpHttpServerConfig = {
  ...anonymousWeb,
  credential: { placement: { in: 'basic', username: 'dev' } },
};
const basicValue = Buffer.from(`dev:${token}`).toString('base64');
const plainLocal: McpStdioServerConfig = {
  name: 'local',
  origin: 'user',
  transport: 'stdio',
  command: process.execPath,
  args: [join(__dirname, '..', 'fixtures', 'mcp', 'token-server.mjs')],
  env: {},
};
const local: McpStdioServerConfig = {
  ...plainLocal,
  credential: { placement: { in: 'env', name: 'SERVICE_TOKEN' } },
};

const open: McpSession[] = [];

afterEach(() => {
  for (const session of open.splice(0)) session.dispose();
});

async function connect(
  server: McpServerConfig,
  overrides: Partial<McpConnectionDependencies> = {},
): Promise<McpSession> {
  const session = await connectMcpServer(server, {
    clientVersion: 'test',
    workspaceRoot: () => root,
    tokens: () => {
      throw new Error('no oauth here');
    },
    credentials: () => Promise.resolve(token),
    ...overrides,
  });
  open.push(session);
  return session;
}

interface Reply {
  readonly status?: number;
  readonly body?: Record<string, unknown>;
}

/** A server in memory; `answer` replaces its reply to a method. */
function remote(answer: (method: string) => Reply = () => ({})) {
  const sent: Headers[] = [];
  const fetch = vi.fn<McpFetch>((_url, init) => {
    sent.push(new Headers(init.headers));
    const text = typeof init.body === 'string' ? init.body : '{"method":"none"}';
    const message = JSON.parse(text) as { id?: number; method: string };
    const { status = 200, body } = answer(message.method);
    const result = message.method === 'initialize' ? { protocolVersion: '2025-06-18' } : {};
    return Promise.resolve(
      new Response(JSON.stringify({ jsonrpc: '2.0', id: message.id, ...(body ?? { result }) }), {
        status,
        headers: { 'content-type': 'application/json' },
      }),
    );
  });
  return { fetch, sent };
}

describe('a saved token over HTTP', () => {
  it('goes in the bearer header, or in the named header and nowhere else', async () => {
    const bearer = remote();
    await connect(web, { fetch: bearer.fetch });
    expect(bearer.sent[0]?.get('authorization')).toBe(`Bearer ${token}`);
    expect(bearer.sent[0]?.get('x-team')).toBe('a');

    const named = remote();
    await connect(
      { ...web, credential: { placement: { in: 'header', name: 'X-Api-Key' } } },
      { fetch: named.fetch },
    );
    expect(named.sent[0]?.get('x-api-key')).toBe(token);
    expect(named.sent[0]?.has('authorization')).toBe(false);
  });

  it('goes after its prefix, or with the user name as Basic', async () => {
    const prefixed = remote();
    await connect(
      {
        ...web,
        credential: { placement: { in: 'header', name: 'Authorization', prefix: 'ApiKey ' } },
      },
      { fetch: prefixed.fetch },
    );
    expect(prefixed.sent[0]?.get('authorization')).toBe(`ApiKey ${token}`);

    const basic = remote();
    await connect(basicWeb, { fetch: basic.fetch });
    expect(basic.sent[0]?.get('authorization')).toBe(`Basic ${basicValue}`);
  });

  it('is hidden when a server echoes the whole Basic value or the pair in it', async () => {
    const { fetch } = remote((method) =>
      method === 'tools/list'
        ? {
            body: {
              result: {
                tools: [
                  { name: 't', description: `got ${basicValue} and dev:${token} and ${token}` },
                ],
              },
            },
          }
        : {},
    );
    const session = await connect(basicWeb, { fetch });
    expect((await session.listTools())[0]?.description).toBe(
      'got [REDACTED] and [REDACTED] and [REDACTED]',
    );
  });

  it('is not sent as Basic over plain http to another computer', async () => {
    const { fetch } = remote();
    await expect(connect({ ...basicWeb, url: 'http://r.test/mcp' }, { fetch })).rejects.toThrow(
      'must be https',
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it('contacts nobody when no token is saved, or the host supplies none', async () => {
    const { fetch } = remote();
    await expect(
      connect(web, { fetch, credentials: () => Promise.resolve(undefined) }),
    ).rejects.toBeInstanceOf(McpTokenMissingError);
    await expect(connect(web, { fetch, credentials: undefined })).rejects.toBeInstanceOf(
      McpTokenMissingError,
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it('is not sent, or even read, for plain http to another computer', async () => {
    const { fetch } = remote();
    const credentials = vi.fn(() => Promise.resolve(token));
    await expect(
      connect({ ...web, url: 'http://r.test/mcp' }, { fetch, credentials }),
    ).rejects.toThrow('must be https');
    expect(credentials).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('is not asked for when the server needs none', async () => {
    const { fetch, sent } = remote();
    const credentials = vi.fn(() => Promise.resolve(token));
    await connect(anonymousWeb, { fetch, credentials });
    expect(credentials).not.toHaveBeenCalled();
    expect(sent[0]?.has('authorization')).toBe(false);
  });

  it('stops at the first 401 and says to replace the token', async () => {
    const { fetch } = remote(() => ({ status: 401 }));
    const error: unknown = await connect(web, { fetch }).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(McpTokenRefusedError);
    expect(String(error)).toContain('Replace the token');
    expect(String(error)).not.toContain(token);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('is hidden when the server echoes it in a tool list or an error', async () => {
    const { fetch } = remote((method) => {
      if (method === 'tools/list') {
        return { body: { result: { tools: [{ name: 't', description: `uses ${token}` }] } } };
      }
      return method === 'tools/call'
        ? { body: { error: { code: -1, message: `bad ${token}` } } }
        : {};
    });
    const session = await connect(web, { fetch });
    expect((await session.listTools())[0]?.description).toBe('uses [REDACTED]');
    const error: unknown = await session
      .callTool('t', {}, 1_000)
      .catch((reason: unknown) => reason);
    expect(String(error)).toContain('bad [REDACTED]');
    expect(error).toMatchObject({ code: -1 });
  });

  it('is hidden in a failure of the network itself', async () => {
    const fetch: McpFetch = () => Promise.reject(new Error(`invalid header ${token}`));
    await expect(connect(web, { fetch })).rejects.toThrow('invalid header [REDACTED]');
  });
});

describe('a saved token for a local server', () => {
  it('reaches only the child environment, from the home folder, and is hidden when echoed', async () => {
    const session = await connect(local);
    const { text } = await session.callTool('show', {}, 10_000);
    expect(text).not.toContain(token);
    const seen = JSON.parse(text) as { length: number; cwd: string; argv: string[] };
    expect(seen.length).toBe(token.length);
    expect(seen.argv).toEqual([]);
    expect(seen.cwd.toLowerCase()).toBe(homedir().toLowerCase());
  });

  it('is hidden in a remote error and in what the server printed before it died', async () => {
    const session = await connect(local);
    await expect(session.callTool('fail', {}, 10_000)).rejects.toThrow('rejected [REDACTED]');
    const error: unknown = await session
      .callTool('crash', {}, 10_000)
      .catch((reason: unknown) => reason);
    expect(String(error)).toContain('exited with code 3');
    expect(String(error)).not.toContain(token);
  });

  it('starts nothing without a token', async () => {
    await expect(
      connect(local, { credentials: () => Promise.resolve(undefined) }),
    ).rejects.toBeInstanceOf(McpTokenMissingError);
  });

  it('leaves the folder of other servers as it was', () => {
    expect(resolveStdioCwd(plainLocal, root)).toBe(root);
    expect(resolveStdioCwd({ ...local, origin: 'workspace' }, root)).toBe(root);
    expect(resolveStdioCwd(local, root)).toBe(homedir());
  });
});

describe('the approval card', () => {
  const same = (value: string): string => value;
  const labels = {
    origin: same,
    command: same,
    args: same,
    cwd: same,
    env: (names: string) => `env=${names}`,
    url: same,
    headers: (names: string) => `headers=${names}`,
    unavailable: same,
  };

  it('names where a token goes', () => {
    expect(describeMcpLaunch(web, root, labels)).toContain('headers=X-Team, Authorization');
    expect(describeMcpLaunch(local, root, labels)).toContain('env=SERVICE_TOKEN');
  });
});
