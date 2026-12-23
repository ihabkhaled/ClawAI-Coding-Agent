import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({}));

vi.mock('../../src/core/network-address', async (importOriginal) => {
  const actual = await importOriginal<typeof NetworkAddress>();
  return {
    ...actual,
    isPublicIpAddress: (address: string) =>
      address === '127.0.0.2' || actual.isPublicIpAddress(address),
  };
});

vi.mock('../../src/sdk/http-address', async (importOriginal) => {
  const actual = await importOriginal<typeof HttpAddress>();
  return {
    ...actual,
    classifyAddress: (address: string) =>
      address === '127.0.0.2' ? 'public' : actual.classifyAddress(address),
  };
});

import { tokenSecretKey } from '../../src/core/mcp/mcp-oauth';
import { createMcpOAuth } from '../../src/headless/mcp/mcp-login-service';
import { connectMcpServer } from '../../src/infrastructure/mcp/mcp-connection-factory';
import { downloadBytes } from '../../src/infrastructure/plugin-download';
import { pinnedFetch } from '../../src/sdk/pinned-fetch';
import { McpOAuthService } from '../../src/services/mcp-oauth-service';
import { ServerReadinessService } from '../../src/services/server-readiness-service';
import {
  answering,
  INTERNAL,
  PUBLIC_STAND_IN,
  rebindSystemDns,
  startRebindingPair,
  type RebindingPair,
} from '../helpers/rebinding';

import type { McpHttpServerConfig } from '../../src/core/mcp/mcp.types';
import type * as NetworkAddress from '../../src/core/network-address';
import type * as HttpAddress from '../../src/sdk/http-address';
import type { McpSecretStore } from '../../src/services/mcp-oauth-service.types';

/**
 * Each path runs through its real network sender. The guard is told a public
 * address; the resolver a connection would ask again says "inside". The internal
 * server must receive nothing.
 */

const NAME = 'rebind.invalid';
const PUBLIC_ONCE = { [NAME]: [[PUBLIC_STAND_IN]] };

let pair: RebindingPair;

beforeEach(async () => {
  pair = await startRebindingPair();
  rebindSystemDns(NAME);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await pair.close();
});

const url = (path: string, scheme = 'https'): string =>
  `${scheme}://${NAME}:${String(pair.port)}${path}`;

function expectOnlyPublicWasDialled(): void {
  expect(pair.internal).toEqual({ connections: 0, received: '' });
  expect(pair.public.connections).toBeGreaterThan(0);
}

function expectNothingWasDialled(): void {
  expect([pair.public.connections, pair.internal.connections]).toEqual([0, 0]);
}

function probe(
  origin: string,
  resolve: (host: string) => Promise<readonly string[]>,
  user = false,
) {
  const service = new ServerReadinessService(
    () => ({
      allowedOrigins: [origin],
      privateOrigins: user ? [origin] : [],
      allowExternalNavigationWithApproval: false,
      allowDownloads: false,
      maxDownloadBytes: 1_024,
    }),
    { evidence: () => ({ running: true, logs: '' }) },
    undefined,
    resolve,
  );
  return service.wait({ url: `${origin}/health`, attempts: 1 }, 'runtime:rebind-0001');
}

describe('readiness probe', () => {
  it('connects to the judged address, whatever a second lookup says', async () => {
    const receipt = await probe(url('', 'http'), answering(PUBLIC_ONCE));
    expectOnlyPublicWasDialled();
    expect(pair.public.received.toLowerCase()).toContain(`host: ${NAME}:${String(pair.port)}`);
    expect(receipt).toMatchObject({ ready: true, status: 200 });
  });

  it('keeps the TLS name of an https origin', async () => {
    await probe(url(''), answering(PUBLIC_ONCE));
    expectOnlyPublicWasDialled();
    expect(pair.public.received).toContain(NAME);
  });

  it('tries every judged address of a name the user listed', async () => {
    // A dev server often listens on IPv4 only while `localhost` answers ::1 first.
    const receipt = await probe(
      `http://mine.invalid:${String(pair.port)}`,
      answering({ 'mine.invalid': [['::1', INTERNAL]] }),
      true,
    );
    expect(receipt).toMatchObject({ ready: true });
    expect(pair.internal.connections).toBe(1);
  });
});

function store(entries: Record<string, string> = {}): McpSecretStore {
  const map = new Map(Object.entries(entries));
  return {
    get: (key) => Promise.resolve(map.get(key)),
    store: (key, value) => {
      map.set(key, value);
      return Promise.resolve();
    },
    delete: (key) => {
      map.delete(key);
      return Promise.resolve();
    },
  };
}

function mcpServer(serverUrl: string, configured: boolean): McpHttpServerConfig {
  return {
    name: 'remote',
    origin: 'user',
    transport: 'http',
    url: serverUrl,
    headers: {},
    oauth: {
      clientId: 'client-1',
      scopes: [],
      ...(configured
        ? { authorizationEndpoint: url('/authorize'), tokenEndpoint: url('/token') }
        : {}),
    },
  };
}

describe('MCP OAuth', () => {
  it('sends the metadata request to the judged address', async () => {
    const options = { store: store(), resolve: answering(PUBLIC_ONCE) };
    const oauth = createMcpOAuth(options);
    await expect(oauth.tokenProvider(mcpServer(url('/mcp'), false)).renew()).rejects.toThrow();
    expectOnlyPublicWasDialled();
    expect(pair.public.received).toContain(NAME);
  });

  it('sends the token request to the judged address', async () => {
    const server = mcpServer(url('/mcp'), true);
    const stale = JSON.stringify({ accessToken: 'old', refreshToken: 'r1', expiresAt: 1 });
    const options = {
      store: store({ [tokenSecretKey(server)]: stale }),
      resolve: answering(PUBLIC_ONCE),
    };
    await expect(createMcpOAuth(options).tokenProvider(server).current()).resolves.toBeUndefined();
    expectOnlyPublicWasDialled();
    expect(pair.public.received).toContain(NAME);
  });
});

/** Metadata is answered in memory; the token POST goes through the real pinned sender. */
function discovered(
  serverName: string,
  tokenEndpoint: string,
  resolve: (host: string) => Promise<readonly string[]>,
) {
  const opened: string[] = [];
  const service = new McpOAuthService({
    secrets: store(),
    callbacks: {
      open: () =>
        Promise.resolve({
          callbackUri: 'http://127.0.0.1:5555/auth/callback',
          waitForCallback: () => Promise.resolve('the-code'),
          confirmAuthorization: () => undefined,
          rejectAuthorization: () => undefined,
          dispose: () => undefined,
        }),
    },
    confirmSignIn: () => Promise.resolve(true),
    openBrowser: (page) => {
      opened.push(page);
      return Promise.resolve(true);
    },
    fetch: (...call) =>
      call[1].method === 'POST'
        ? pinnedFetch(...call)
        : Promise.resolve(
            new Response(
              JSON.stringify({
                issuer: `https://${serverName}`,
                authorization_endpoint: `https://${serverName}/authorize`,
                token_endpoint: tokenEndpoint,
                code_challenge_methods_supported: ['S256'],
              }),
            ),
          ),
    now: () => 1_000,
    resolve,
  });
  const token = service.tokenProvider(mcpServer(`https://${serverName}/mcp`, false)).renew();
  return { token, opened };
}

describe('MCP OAuth discovered endpoints', () => {
  it('pins the discovered token endpoint to the address judged for it', async () => {
    const resolve = answering({ 'public.invalid': [[PUBLIC_STAND_IN]], ...PUBLIC_ONCE });
    await expect(discovered('public.invalid', url('/token'), resolve).token).rejects.toThrow();
    expectOnlyPublicWasDialled();
  });

  it('judges the token endpoint again right before the secret is sent', async () => {
    const resolve = answering({
      'public.invalid': [[PUBLIC_STAND_IN]],
      [NAME]: [[PUBLIC_STAND_IN], [INTERNAL]],
    });
    await expect(discovered('public.invalid', url('/token'), resolve).token).rejects.toThrow(
      /not a public address/u,
    );
    expectNothingWasDialled();
  });

  it('judges the server by the lookup its metadata came from, not a later one', async () => {
    const resolve = answering({
      // Public while the metadata is fetched, inside when asked again.
      'public.invalid': [[PUBLIC_STAND_IN], ['10.0.0.1']],
      [NAME]: [[INTERNAL]],
    });
    const attempt = discovered('public.invalid', url('/token'), resolve);
    await expect(attempt.token).rejects.toThrow(/not a public address/u);
    expect(attempt.opened).toEqual([]);
    expectNothingWasDialled();
  });
});

describe('plugin download', () => {
  it('connects to the judged address with the real sender', async () => {
    await expect(
      downloadBytes(url('/p.zip'), undefined, { lookup: answering(PUBLIC_ONCE) }),
    ).rejects.toMatchObject({ code: 'unreachable' });
    expectOnlyPublicWasDialled();
    expect(pair.public.received).toContain(NAME);
  });
});

const connect = (serverUrl: string, lookup: (host: string) => Promise<readonly string[]>) => {
  const dependencies = {
    clientVersion: '1',
    workspaceRoot: () => undefined,
    tokens: () => ({
      current: () => Promise.resolve(undefined),
      renew: () => Promise.resolve(undefined),
    }),
    lookup,
  };
  return connectMcpServer(
    { name: 'r', origin: 'user', transport: 'http', url: serverUrl, headers: {} },
    dependencies,
  );
};

describe('MCP HTTP transport', () => {
  it('connects to the judged address, whatever a second lookup says', async () => {
    await expect(connect(url('/mcp'), answering(PUBLIC_ONCE))).rejects.toThrow();
    expectOnlyPublicWasDialled();
    expect(pair.public.received).toContain(NAME);
  });

  it.each(['169.254.169.254', '64:ff9b::a9fe:a9fe', 'fd00:ec2::254'])(
    'sends nothing when the name resolves to the metadata address %s',
    async (address) => {
      await expect(
        connect(url('/mcp'), answering({ [NAME]: [[PUBLIC_STAND_IN, address]] })),
      ).rejects.toThrow(/metadata/u);
      expectNothingWasDialled();
    },
  );

  it('sends nothing over plain http when localhost does not mean this machine', async () => {
    await expect(
      connect(
        `http://localhost:${String(pair.port)}/mcp`,
        answering({ localhost: [[PUBLIC_STAND_IN]] }),
      ),
    ).rejects.toThrow(/loopback/u);
    expectNothingWasDialled();
  });

  it('still reaches a server of the user inside the network', async () => {
    await expect(
      connect(url('/mcp', 'https'), answering({ [NAME]: [[INTERNAL]] })),
    ).rejects.toThrow();
    expect(pair.internal.connections).toBeGreaterThan(0);
    expect(pair.public.connections).toBe(0);
  });
});
