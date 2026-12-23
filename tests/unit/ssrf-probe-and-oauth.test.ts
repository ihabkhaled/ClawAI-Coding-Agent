import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({}));

import { isAdmissibleMcpUrl } from '../../src/core/mcp/mcp-config';
import { McpHttpTransport } from '../../src/infrastructure/mcp/mcp-http-transport';
import { approveConfiguredMcpUrl } from '../../src/infrastructure/mcp/mcp-oauth-endpoint-guard';
import { McpOAuthService } from '../../src/services/mcp-oauth-service';
import { ServerReadinessService } from '../../src/services/server-readiness-service';

import type { McpHttpServerConfig } from '../../src/core/mcp/mcp.types';
import type { BrowserResolver } from '../../src/sdk/browser-egress.types';

const answers: Readonly<Record<string, readonly string[]>> = {
  localhost: ['127.0.0.1', '::1'],
  'docs.example.org': ['93.184.216.34'],
  'inside.example.org': ['93.184.216.34', '10.0.0.5'],
  'meta.example.org': ['64:ff9b::a9fe:a9fe'],
  'nat.example.org': ['64:ff9b:1::a00:1'],
  'mine.example.org': ['10.0.0.7'],
  'mcp.example.com': ['93.184.216.34'],
  'auth.example.com': ['93.184.216.34'],
  'auth-inside.example.com': ['10.1.1.1'],
  'mcp.corp.example.com': ['10.2.0.1'],
  'auth.corp.example.com': ['10.2.0.2'],
};

const resolve: BrowserResolver = (host) => {
  const found = answers[host];
  return found === undefined ? Promise.reject(new Error('ENOTFOUND')) : Promise.resolve(found);
};

function readiness(workspace: readonly string[], user: readonly string[] = []) {
  const request = vi.fn<typeof fetch>(() => Promise.resolve(new Response('', { status: 200 })));
  const service = new ServerReadinessService(
    () => ({
      allowedOrigins: [...workspace, ...user],
      privateOrigins: [...user],
      allowExternalNavigationWithApproval: false,
      allowDownloads: false,
      maxDownloadBytes: 1_024,
    }),
    { evidence: () => ({ running: true, logs: '' }) },
    request,
    resolve,
  );
  const probe = (url: string) => service.wait({ url, attempts: 1 }, 'runtime:ssrf-0001');
  return { probe, request };
}

describe('MCP plain http stays on this machine', () => {
  // With no answer there is no pinned address, so only a proxy could carry the
  // request, and the proxy would take the token to whatever the name means there.
  it('refuses plain http to a name this machine cannot resolve', async () => {
    await expect(approveConfiguredMcpUrl('http://tools.example.org/mcp', resolve)).rejects.toThrow(
      'plain http',
    );
  });

  it('still admits an unresolved https name, which only a proxy can carry', async () => {
    await expect(
      approveConfiguredMcpUrl('https://tools.example.org/mcp', resolve),
    ).resolves.toMatchObject({ pin: { addresses: [] } });
  });

  it('admits plain http where every answer is loopback', async () => {
    await expect(
      approveConfiguredMcpUrl('http://localhost:3000/mcp', resolve),
    ).resolves.toMatchObject({ pin: { addresses: ['127.0.0.1', '::1'] } });
  });
});

describe('readiness probe: a workspace origin never reaches inside', () => {
  it.each([
    'http://127.0.0.1:3000',
    'http://[::ffff:7f00:1]:3000',
    'http://192.168.1.1',
    'http://169.254.169.254',
    'http://[fd00:ec2::254]',
    'http://metadata.goog',
    'http://nas.lan',
    'https://inside.example.org',
    'https://meta.example.org',
    'https://nat.example.org',
  ])('sends nothing to %s when only the workspace listed it', async (origin) => {
    const { probe, request } = readiness([origin]);
    await expect(probe(`${origin}/health`)).resolves.toMatchObject({ ready: false });
    expect(request).not.toHaveBeenCalled();
  });

  it.each(['http://localhost:3000', 'http://127.0.0.1:3000', 'https://mine.example.org'])(
    'still probes %s when the user listed it',
    async (origin) => {
      const { probe, request } = readiness([], [origin]);
      await expect(probe(`${origin}/health`)).resolves.toMatchObject({ ready: true });
      expect(request).toHaveBeenCalledTimes(1);
    },
  );

  it.each(['http://169.254.169.254', 'http://metadata.google.internal'])(
    'never probes %s, even when the user listed it',
    async (origin) => {
      const { probe, request } = readiness([], [origin]);
      await expect(probe(`${origin}/latest`)).resolves.toMatchObject({ ready: false });
      expect(request).not.toHaveBeenCalled();
    },
  );

  it('still probes a public workspace origin, without following redirects', async () => {
    const { probe, request } = readiness(['https://docs.example.org']);
    await expect(probe('https://docs.example.org/health')).resolves.toMatchObject({ ready: true });
    expect(request.mock.calls[0]?.[1]).toMatchObject({ redirect: 'manual' });
  });
});

const server = (url: string): McpHttpServerConfig => ({
  name: 'remote',
  origin: 'user',
  transport: 'http',
  url,
  headers: {},
  oauth: { clientId: 'client-1', scopes: [] },
});

async function signIn(serverUrl: string, tokenEndpoint: string, authorizationEndpoint: string) {
  const posted: string[] = [];
  const opened: string[] = [];
  const service = new McpOAuthService({
    secrets: {
      get: () => Promise.resolve(undefined),
      store: () => Promise.resolve(),
      delete: () => Promise.resolve(),
    },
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
    openBrowser: (url) => {
      opened.push(url);
      return Promise.resolve(true);
    },
    fetch: (input, init) => {
      if (init.method === 'POST') posted.push(input);
      const payload =
        init.method === 'POST'
          ? { access_token: 'granted', token_type: 'Bearer' }
          : {
              issuer: new URL(serverUrl).origin,
              authorization_endpoint: authorizationEndpoint,
              token_endpoint: tokenEndpoint,
              code_challenge_methods_supported: ['S256'],
            };
      return Promise.resolve(new Response(JSON.stringify(payload), { status: 200 }));
    },
    now: () => 1_000,
    resolve,
  });
  const token = service.tokenProvider(server(serverUrl)).renew();
  return { token, posted, opened };
}

/** A metadata endpoint is already refused by the schema of the metadata answer. */
const REFUSED = /MCP authorization endpoint|token_endpoint/u;

const PUBLIC_SERVER = 'https://mcp.example.com/mcp';
const GOOD = 'https://auth.example.com/authorize';

describe('MCP OAuth discovery: a public server cannot point requests inside', () => {
  it.each([
    'http://127.0.0.1:9200/_shutdown',
    'http://localhost:2375/containers/create',
    'https://10.0.0.5/token',
    'https://[::ffff:a9fe:a9fe]/token',
    'https://[fd00:ec2::254]/token',
    'https://metadata.google.internal/token',
    'https://vault.internal/token',
    'https://auth-inside.example.com/token',
    'https://unknown.example.com/token',
  ])('never posts to a discovered token endpoint %s', async (tokenEndpoint) => {
    const { token, posted, opened } = await signIn(PUBLIC_SERVER, tokenEndpoint, GOOD);
    await expect(token).rejects.toThrow(REFUSED);
    expect(posted).toEqual([]);
    expect(opened).toEqual([]);
  });

  it('never opens a discovered authorization page inside the network', async () => {
    const { token, opened } = await signIn(
      PUBLIC_SERVER,
      'https://auth.example.com/token',
      'https://192.168.0.1/authorize',
    );
    await expect(token).rejects.toThrow(/MCP authorization endpoint/u);
    expect(opened).toEqual([]);
  });

  it.each([
    [PUBLIC_SERVER, 'https://auth.example.com/token'],
    ['http://127.0.0.1:8123/mcp', 'http://127.0.0.1:8123/token'],
    ['https://mcp.corp.example.com/mcp', 'https://auth.corp.example.com/token'],
    ['https://tools.internal/mcp', 'https://auth.internal/token'],
  ])('still signs in %s through %s', async (serverUrl, tokenEndpoint) => {
    const { token, posted } = await signIn(serverUrl, tokenEndpoint, tokenEndpoint);
    await expect(token).resolves.toBe('granted');
    expect(posted).toEqual([tokenEndpoint]);
  });

  it('refuses a metadata endpoint even for a local server', async () => {
    const { token, posted } = await signIn(
      'https://tools.internal/mcp',
      'https://metadata.google.internal/token',
      'https://tools.internal/authorize',
    );
    await expect(token).rejects.toThrow(REFUSED);
    expect(posted).toEqual([]);
  });
});

describe('MCP URLs and transport', () => {
  it.each([
    'https://169.254.169.254/mcp',
    'https://[fd00:ec2::254]/mcp',
    'https://[::ffff:a9fe:a9fe]/mcp',
    'https://metadata.google.internal./mcp',
  ])('does not admit %s', (url) => {
    expect(isAdmissibleMcpUrl(url)).toBe(false);
  });

  it.each([
    'https://tools.example.com/mcp',
    'https://10.0.0.5/mcp',
    'http://localhost:3000/mcp',
    'http://127.0.0.1:3000/mcp',
    'http://[::1]:3000/mcp',
  ])("still admits the user's own %s", (url) => {
    expect(isAdmissibleMcpUrl(url)).toBe(true);
  });

  it('never follows a redirect, the session DELETE included', async () => {
    const inits: RequestInit[] = [];
    const transport = new McpHttpTransport(
      { url: 'https://tools.example.com/mcp', headers: {} },
      { current: () => Promise.resolve(undefined), renew: () => Promise.resolve(undefined) },
      (_url, init) => {
        inits.push(init);
        return Promise.resolve(
          new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: {} }), {
            status: 200,
            headers: { 'content-type': 'application/json', 'mcp-session-id': 's1' },
          }),
        );
      },
    );
    await transport.request('initialize', {}, 1_000);
    transport.dispose();
    expect(inits.map((init) => [init.method, init.redirect])).toEqual([
      ['POST', 'error'],
      ['DELETE', 'error'],
    ]);
  });
});
