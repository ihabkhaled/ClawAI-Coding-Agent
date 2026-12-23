import { describe, expect, it, vi } from 'vitest';

import { tokenSecretKey } from '../../src/core/mcp/mcp-oauth';
import { clientSecretKey } from '../../src/core/mcp/mcp-oauth-registration';
import { McpHttpTransport } from '../../src/infrastructure/mcp/mcp-http-transport';
import { McpOAuthService } from '../../src/services/mcp-oauth-service';
import {
  ISSUER,
  MOVED,
  NOW,
  RESOURCE_URL,
  authorizationServer,
  expire,
  harness,
  json,
  metadata,
  resource,
  server,
  standard,
} from '../helpers/mcp-oauth-harness';

import type { McpAuthChallenge } from '../../src/core/mcp/mcp-oauth.types';
import type { McpTokenProvider } from '../../src/infrastructure/mcp/mcp-transport.types';
import type { McpSignInRequest } from '../../src/services/mcp-oauth-service.types';

describe('sign-in to a server with no configured client id', () => {
  it('discovers, registers, and signs in with PKCE and the resource', async () => {
    const h = harness(standard());
    await expect(h.provider.renew()).resolves.toBe('granted');

    const page = h.opened[0];
    expect(page?.origin).toBe(ISSUER);
    expect(page?.searchParams.get('client_id')).toBe('client-of-auth.example.test');
    expect(page?.searchParams.get('code_challenge_method')).toBe('S256');
    expect(page?.searchParams.get('resource')).toBe(server.url);
    const registration = h.sent(`${ISSUER}/register`)[0];
    expect(JSON.parse(String(registration?.init.body))).toMatchObject({
      redirect_uris: [page?.searchParams.get('redirect_uri')],
    });
    expect(h.form(`${ISSUER}/token`).get('resource')).toBe(server.url);
    expect(h.secrets.has(clientSecretKey(server, ISSUER))).toBe(true);
  });

  it('pins every request, follows no redirect and sends no configured header', async () => {
    const h = harness(standard());
    await h.provider.renew();
    for (const { init, pin } of h.requests) {
      expect(pin).toEqual(['93.184.216.34']);
      expect(init.redirect).toMatch(/^(?:error|manual)$/u);
      expect(new Headers(init.headers).has('x-team')).toBe(false);
    }
  });

  it('uses the metadata address and the scopes of the challenge', async () => {
    const hint = 'https://mcp.example.test/custom-metadata';
    const h = harness({ [hint]: resource(ISSUER, ['all']), ...authorizationServer(ISSUER) });
    await h.provider.renew(undefined, { resourceMetadataUrl: hint, scopes: ['read'] });
    expect(h.sent(RESOURCE_URL)).toHaveLength(0);
    expect(h.sent(server.url)).toHaveLength(0);
    expect(h.opened[0]?.searchParams.get('scope')).toBe('read');
  });

  it('asks the server for its challenge when no refused request led here', async () => {
    const hint = 'https://mcp.example.test/custom-metadata';
    const h = harness({
      [server.url]: () =>
        json({}, 401, { 'WWW-Authenticate': `Bearer resource_metadata="${hint}"` }),
      [hint]: resource(ISSUER, ['all']),
      ...authorizationServer(ISSUER),
    });
    await h.provider.renew();
    expect(h.opened[0]?.searchParams.get('scope')).toBe('all');
  });

  it('falls back to OpenID discovery', async () => {
    const h = harness({
      ...standard(),
      [`${ISSUER}/.well-known/oauth-authorization-server`]: () => json({}, 404),
      [`${ISSUER}/.well-known/openid-configuration`]: () => json(metadata(ISSUER)),
    });
    await expect(h.provider.renew()).resolves.toBe('granted');
  });

  it('sends a returned secret as Basic and stores it in the secret store only', async () => {
    const h = harness({
      ...standard(),
      [`${ISSUER}/register`]: () => json({ client_id: 'c1', client_secret: 'value-one' }, 201),
    });
    await h.provider.renew();
    const token = h.sent(`${ISSUER}/token`)[0];
    expect(new Headers(token?.init.headers).get('authorization')).toMatch(/^Basic /u);
    expect(h.form(`${ISSUER}/token`).has('client_secret')).toBe(false);
    expect(h.secrets.get(clientSecretKey(server, ISSUER))).toContain('value-one');
    expect(h.secrets.get(tokenSecretKey(server))).not.toContain('value-one');
    expect(String(h.opened[0])).not.toContain('value-one');
  });
});

describe('what a sign-in refuses', () => {
  const refused = async (h: ReturnType<typeof harness>, message: string | RegExp) => {
    await expect(h.provider.renew()).rejects.toThrow(message);
    expect(h.secrets.size).toBe(0);
  };

  it('metadata of another issuer, before the browser opens', async () => {
    const h = harness({
      ...standard(),
      [`${ISSUER}/.well-known/oauth-authorization-server`]: () => json(metadata(MOVED)),
    });
    await refused(h, 'different issuer');
    expect(h.opened).toEqual([]);
  });

  it('a wrong or a missing promised iss, before the code is sent', async () => {
    const wrong = harness(standard());
    wrong.answer.iss = MOVED;
    await refused(wrong, 'expected authorization server');
    expect(wrong.sent(`${ISSUER}/token`)).toEqual([]);

    const missing = harness({
      ...standard(),
      ...authorizationServer(ISSUER, { authorization_response_iss_parameter_supported: true }),
    });
    await refused(missing, 'expected authorization server');
    expect(missing.sent(`${ISSUER}/token`)).toEqual([]);
  });

  it('an authorization server or registration endpoint inside the network', async () => {
    const inside = harness(standard(), {}, { 'auth.example.test': '10.0.0.5' });
    await refused(inside, 'not a public address');
    expect(inside.requests.some(({ url }) => url.startsWith(ISSUER))).toBe(false);

    const extra = { registration_endpoint: 'https://inner.example.test/register' };
    const register = harness(
      { ...standard(), ...authorizationServer(ISSUER, extra) },
      {},
      { 'inner.example.test': '10.0.0.5' },
    );
    await refused(register, 'not a public address');
    expect(register.sent('https://inner.example.test/register')).toEqual([]);
  });

  it('an outage of the resource metadata, rather than guessing another server', async () => {
    const h = harness({ ...standard(), [RESOURCE_URL]: () => json({}, 503) });
    await refused(h, 'unavailable');
  });

  it('an oversized registration answer', async () => {
    const h = harness({
      ...standard(),
      [`${ISSUER}/register`]: () => json({ client_id: 'c', padding: 'x'.repeat(300_000) }, 201),
    });
    await refused(h, 'larger than the bound');
    expect(h.opened).toEqual([]);
  });

  it('a refused registration, naming the known code only', async () => {
    const h = harness({
      ...standard(),
      [`${ISSUER}/register`]: () =>
        json({ error: 'invalid_redirect_uri', error_description: 'visit evil.test' }, 400),
    });
    await expect(h.provider.renew()).rejects.toThrow(
      /^(?=.*invalid_redirect_uri)(?!.*evil).*clientId/u,
    );
  });

  it('a server without registration, saying what to configure', async () => {
    const extra = { registration_endpoint: undefined };
    await refused(harness({ ...standard(), ...authorizationServer(ISSUER, extra) }), 'clientId');
  });

  it('a configured endpoint without a client id, before any request', async () => {
    const h = harness(standard());
    const mixed = { ...server, oauth: { scopes: [], tokenEndpoint: `${MOVED}/token` } };
    const service = new McpOAuthService({
      secrets: {
        get: () => Promise.resolve(undefined),
        store: () => Promise.resolve(),
        delete: () => Promise.resolve(),
      },
      callbacks: { open: () => Promise.reject(new Error('not reached')) },
      confirmSignIn: () => Promise.resolve(true),
      openBrowser: () => Promise.resolve(true),
      fetch: (url, init) => {
        h.requests.push({ url, init, pin: undefined });
        return Promise.resolve(json({}));
      },
      now: () => NOW,
    });
    await expect(service.tokenProvider(mixed).renew()).rejects.toThrow('needs a clientId');
    expect(h.requests).toEqual([]);
  });
});

describe('stored clients and a changed issuer', () => {
  it('refreshes with the registered client and without a new sign-in', async () => {
    const h = harness(standard());
    await h.provider.renew();
    expire(h.secrets);
    await expect(h.provider.current()).resolves.toBe('granted');
    expect(h.form(`${ISSUER}/token`).get('grant_type')).toBe('refresh_token');
    expect(h.form(`${ISSUER}/token`).get('client_id')).toBe('client-of-auth.example.test');
    expect(h.sent(`${ISSUER}/register`)).toHaveLength(1);
    expect(h.opened).toHaveLength(1);
  });

  it('never gives a new issuer the old client or refresh token', async () => {
    const h = harness(standard());
    await h.provider.renew();
    expire(h.secrets);
    h.table.set(RESOURCE_URL, resource(MOVED));
    for (const [url, route] of Object.entries(authorizationServer(MOVED))) h.table.set(url, route);

    await expect(h.provider.renew()).resolves.toBe('granted');

    const bodies = h.sent(`${MOVED}/token`).map(({ init }) => String(init.body));
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toContain('grant_type=authorization_code');
    expect(h.opened[1]?.searchParams.get('client_id')).toBe('client-of-new-auth.example.test');
    expect(h.secrets.has(clientSecretKey(server, ISSUER))).toBe(false);
  });
});

describe('more scopes after a 403', () => {
  const challenge: McpAuthChallenge = { error: 'insufficient_scope', scopes: ['read', 'write'] };

  async function signedIn() {
    const confirm = vi.fn((_request: McpSignInRequest) => Promise.resolve(true));
    const routes = { ...standard(), [RESOURCE_URL]: resource(ISSUER, ['read']) };
    const h = harness(routes, { confirmSignIn: confirm });
    await h.provider.renew();
    return { ...h, confirm };
  }

  it('asks with the missing scopes, then signs in for old and new together', async () => {
    const h = await signedIn();
    await expect(h.provider.stepUp?.(challenge)).resolves.toBe('granted');
    expect(h.confirm).toHaveBeenLastCalledWith({
      server: 'remote',
      url: server.url,
      signInHost: 'auth.example.test',
      addedScopes: ['write'],
    });
    expect(h.opened[1]?.searchParams.get('scope')).toBe('read write');
    // The same demand again was answered already: nobody is asked twice.
    await expect(h.provider.stepUp?.(challenge)).resolves.toBeUndefined();
    expect(h.confirm).toHaveBeenCalledTimes(2);
  });

  it('keeps the old token and opens nothing on a no', async () => {
    const h = await signedIn();
    const before = h.secrets.get(tokenSecretKey(server));
    h.confirm.mockResolvedValueOnce(false);
    await expect(h.provider.stepUp?.(challenge)).resolves.toBeUndefined();
    expect(h.opened).toHaveLength(1);
    expect(h.sent(`${ISSUER}/register`)).toHaveLength(1);
    expect(h.secrets.get(tokenSecretKey(server))).toBe(before);
  });

  it('refuses more scopes than a person can read', async () => {
    const h = await signedIn();
    const scopes = Array.from({ length: 21 }, (_, index) => `s${String(index)}`);
    await expect(h.provider.stepUp?.({ scopes })).resolves.toBeUndefined();
    expect(h.confirm).toHaveBeenCalledTimes(1);
  });
});

describe('the transport and a 403', () => {
  function transport(header: string, stepUp?: McpTokenProvider['stepUp']) {
    const tokens: (string | null)[] = [];
    const provider: McpTokenProvider = {
      current: () => Promise.resolve('narrow'),
      renew: () => Promise.resolve(undefined),
      ...(stepUp === undefined ? {} : { stepUp }),
    };
    const endpoint = { url: server.url, headers: {} };
    const client = new McpHttpTransport(endpoint, provider, (_url, init) => {
      const token = new Headers(init.headers).get('authorization');
      tokens.push(token);
      return Promise.resolve(
        token === 'Bearer wide'
          ? json({ jsonrpc: '2.0', id: 1, result: 'done' })
          : json({}, 403, { 'WWW-Authenticate': header }),
      );
    });
    return { client, tokens };
  }
  const HEADER = 'Bearer error="insufficient_scope", scope="write"';

  it('repeats the request once with the wider token', async () => {
    const { client, tokens } = transport(HEADER, () => Promise.resolve('wide'));
    await expect(client.request('tools/call', {}, 1_000)).resolves.toBe('done');
    expect(tokens).toEqual(['Bearer narrow', 'Bearer wide']);
  });

  it('stops after one more refusal', async () => {
    const { client, tokens } = transport(HEADER, () => Promise.resolve('still-narrow'));
    await expect(client.request('tools/call', {}, 1_000)).rejects.toThrow('HTTP 403');
    expect(tokens).toHaveLength(2);
  });

  it('asks nobody about an ordinary 403', async () => {
    const stepUp = vi.fn(() => Promise.resolve('wide'));
    const { client } = transport('Bearer error="invalid_token"', stepUp);
    await expect(client.request('tools/call', {}, 1_000)).rejects.toThrow('HTTP 403');
    expect(stepUp).not.toHaveBeenCalled();
  });
});

describe('the sign-in host is shown first', () => {
  it('names the host, and on a no registers and opens nothing', async () => {
    const confirm = vi.fn((_request: McpSignInRequest) => Promise.resolve(false));
    const h = harness(standard(), { confirmSignIn: confirm });
    await expect(h.provider.renew()).resolves.toBeUndefined();
    expect(confirm.mock.calls[0]?.[0]).toMatchObject({ signInHost: 'auth.example.test' });
    expect(h.sent(`${ISSUER}/register`)).toEqual([]);
    expect(h.opened).toEqual([]);
    expect(h.secrets.size).toBe(0);
  });
});
