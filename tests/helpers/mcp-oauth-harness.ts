import { tokenSecretKey } from '../../src/core/mcp/mcp-oauth';
import { McpOAuthService } from '../../src/services/mcp-oauth-service';

import type { McpHttpServerConfig } from '../../src/core/mcp/mcp.types';
import type { McpOAuthDependencies } from '../../src/services/mcp-oauth-service.types';

export const NOW = 1_000_000;
export const ISSUER = 'https://auth.example.test';
export const MOVED = 'https://new-auth.example.test';
export const RESOURCE_URL = 'https://mcp.example.test/.well-known/oauth-protected-resource/v1/mcp';

export const server: McpHttpServerConfig = {
  name: 'remote',
  origin: 'user',
  transport: 'http',
  url: 'https://mcp.example.test/v1/mcp',
  headers: { 'X-Team': 'a' },
  oauth: { scopes: [] },
};

export type Route = (init: RequestInit) => Response;

export const json = (
  value: unknown,
  status = 200,
  headers: Record<string, string> = {},
): Response => new Response(JSON.stringify(value), { status, headers });

export const metadata = (issuer: string, extra: Record<string, unknown> = {}) => ({
  issuer,
  authorization_endpoint: `${issuer}/authorize`,
  token_endpoint: `${issuer}/token`,
  registration_endpoint: `${issuer}/register`,
  code_challenge_methods_supported: ['S256'],
  ...extra,
});

/** An authorization server at `issuer`; every request it gets is recorded by the harness. */
export function authorizationServer(issuer: string, extra: Record<string, unknown> = {}) {
  return {
    [`${issuer}/.well-known/oauth-authorization-server`]: () => json(metadata(issuer, extra)),
    [`${issuer}/register`]: () => json({ client_id: `client-of-${new URL(issuer).hostname}` }, 201),
    [`${issuer}/token`]: () =>
      json({ access_token: 'granted', refresh_token: 'r1', expires_in: 3600 }),
  };
}

export const resource = (issuer: string, scopes?: readonly string[]) => () =>
  json({
    resource: server.url,
    authorization_servers: [issuer],
    ...(scopes === undefined ? {} : { scopes_supported: scopes }),
  });

export function harness(
  routes: Record<string, Route>,
  overrides: Partial<McpOAuthDependencies> = {},
  addresses: Readonly<Record<string, string>> = {},
  target: McpHttpServerConfig = server,
) {
  const table = new Map<string, Route>(Object.entries(routes));
  const secrets = new Map<string, string>();
  const requests: { url: string; init: RequestInit; pin: readonly string[] | undefined }[] = [];
  const opened: URL[] = [];
  const answer: { iss: string | undefined } = { iss: undefined };
  let port = 5_000;
  const deps: McpOAuthDependencies = {
    secrets: {
      get: (key) => Promise.resolve(secrets.get(key)),
      store: (key, value) => {
        secrets.set(key, value);
        return Promise.resolve();
      },
      delete: (key) => {
        secrets.delete(key);
        return Promise.resolve();
      },
    },
    callbacks: {
      open: (_state, fixed) => {
        port += 1;
        return Promise.resolve({
          callbackUri: `http://127.0.0.1:${String(fixed ?? port)}/auth/callback`,
          responseIssuer: answer.iss,
          waitForCallback: () => Promise.resolve('the-code'),
          confirmAuthorization: () => undefined,
          rejectAuthorization: () => undefined,
          dispose: () => undefined,
        });
      },
    },
    confirmSignIn: () => Promise.resolve(true),
    openBrowser: (url) => {
      opened.push(new URL(url));
      return Promise.resolve(true);
    },
    fetch: (url, init, pin) => {
      requests.push({ url, init, pin: pin?.addresses });
      return Promise.resolve(table.get(url)?.(init) ?? new Response('', { status: 404 }));
    },
    now: () => NOW,
    resolve: (host) => Promise.resolve([addresses[host] ?? '93.184.216.34']),
    ...overrides,
  };
  const sent = (url: string) => requests.filter((request) => request.url === url);
  const form = (url: string) => new URLSearchParams(String(sent(url).at(-1)?.init.body));
  const provider = new McpOAuthService(deps).tokenProvider(target);
  return { provider, table, secrets, requests, opened, answer, sent, form };
}

export const standard = () => ({
  [RESOURCE_URL]: resource(ISSUER),
  ...authorizationServer(ISSUER),
});

/** What the harness stored, with the access token already expired. */
export function expire(secrets: Map<string, string>): void {
  const key = tokenSecretKey(server);
  const stored = JSON.parse(secrets.get(key) ?? '{}') as Record<string, unknown>;
  secrets.set(key, JSON.stringify({ ...stored, expiresAt: 1 }));
}
