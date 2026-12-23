import { describe, expect, it } from 'vitest';

import { mcpConfigFileSchema, parseMcpConfig } from '../../src/core/mcp/mcp-config';
import {
  assertResponseIssuer,
  authorizationServerMetadataUrls,
  parseAuthorizationServer,
  parseBearerChallenge,
  parseProtectedResource,
  protectedResourceMetadataUrls,
} from '../../src/core/mcp/mcp-oauth-discovery';
import {
  clientAuthentication,
  clientSecretKey,
  isClientUsable,
  parseRegistration,
  preferredAuthMethod,
  registrationBody,
  registrationErrorCode,
} from '../../src/core/mcp/mcp-oauth-registration';
import { missingScopes, unionScopes } from '../../src/core/mcp/mcp-oauth-scopes';

import type { McpHttpServerConfig } from '../../src/core/mcp/mcp.types';

const SERVER = 'https://mcp.example.test/v1/mcp';
const ISSUER = 'https://auth.example.test';

describe('WWW-Authenticate challenges', () => {
  it('reads the metadata address, the scopes and the error', () => {
    expect(
      parseBearerChallenge(
        'Basic realm="x", Bearer error="insufficient_scope", scope="files:read files:write", resource_metadata="https://mcp.example.test/meta"',
      ),
    ).toEqual({
      error: 'insufficient_scope',
      scopes: ['files:read', 'files:write'],
      resourceMetadataUrl: 'https://mcp.example.test/meta',
    });
  });

  it.each([null, '', 'Basic realm="x"', 'Bearer', `Bearer scope="${'a'.repeat(9_000)}"`])(
    'finds nothing in %s',
    (header) => {
      const challenge = parseBearerChallenge(header);
      expect(challenge.scopes).toEqual([]);
      expect(challenge.resourceMetadataUrl).toBeUndefined();
    },
  );

  it.each([
    'http://mcp.example.test/meta',
    'http://169.254.169.254/latest',
    'file:///etc/passwd',
    'https://user:word@mcp.example.test/meta',
  ])('ignores the metadata address %s', (address) => {
    const challenge = parseBearerChallenge(`Bearer resource_metadata="${address}"`);
    expect(challenge.resourceMetadataUrl).toBeUndefined();
  });

  it('stops at the next scheme and drops scopes that are not scope tokens', () => {
    const challenge = parseBearerChallenge('Bearer scope="ok b\\\\ad \u00e9", Digest scope="no"');
    expect(challenge.scopes).toEqual(['ok']);
  });
});

describe('metadata addresses', () => {
  it('asks for the resource with the path first, then at the root', () => {
    expect(protectedResourceMetadataUrls(SERVER)).toEqual([
      'https://mcp.example.test/.well-known/oauth-protected-resource/v1/mcp',
      'https://mcp.example.test/.well-known/oauth-protected-resource',
    ]);
    expect(protectedResourceMetadataUrls('https://mcp.example.test/')).toHaveLength(1);
  });

  it('asks an issuer in the order the specification gives', () => {
    expect(authorizationServerMetadataUrls(ISSUER)).toEqual([
      `${ISSUER}/.well-known/oauth-authorization-server`,
      `${ISSUER}/.well-known/openid-configuration`,
    ]);
    expect(authorizationServerMetadataUrls(`${ISSUER}/tenant1`)).toEqual([
      `${ISSUER}/.well-known/oauth-authorization-server/tenant1`,
      `${ISSUER}/.well-known/openid-configuration/tenant1`,
      `${ISSUER}/tenant1/.well-known/openid-configuration`,
    ]);
  });
});

describe('protected resource metadata', () => {
  const document = (resource: string) => ({ resource, authorization_servers: [ISSUER] });

  it.each([SERVER, 'https://mcp.example.test', 'https://mcp.example.test/v1/'])(
    'accepts the resource %s',
    (resource) => {
      expect(parseProtectedResource(document(resource), SERVER)).toEqual({
        resource,
        issuer: ISSUER,
        scopes: [],
      });
    },
  );

  it.each([
    'https://other.example.test/v1/mcp',
    'https://mcp.example.test/v1/mc',
    'https://mcp.example.test/v2',
    'https://mcp.example.test:8443/v1/mcp',
  ])('refuses metadata for %s', (resource) => {
    expect(() => parseProtectedResource(document(resource), SERVER)).toThrow('different server');
  });

  it.each([
    undefined,
    '<html>',
    { resource: SERVER },
    { resource: SERVER, authorization_servers: [] },
    { resource: SERVER, authorization_servers: ['http://auth.example.test'] },
    { resource: SERVER, authorization_servers: [`${ISSUER}?tenant=1`] },
  ])('is not metadata: %j', (candidate) => {
    expect(parseProtectedResource(candidate, SERVER)).toBeUndefined();
  });
});

describe('authorization server metadata', () => {
  const document = {
    issuer: ISSUER,
    authorization_endpoint: `${ISSUER}/authorize`,
    token_endpoint: `${ISSUER}/token`,
    code_challenge_methods_supported: ['S256'],
  };

  it('keeps the endpoints and what the server promises', () => {
    expect(
      parseAuthorizationServer(
        {
          ...document,
          registration_endpoint: `${ISSUER}/register`,
          authorization_response_iss_parameter_supported: true,
        },
        ISSUER,
      ),
    ).toMatchObject({
      issuer: ISSUER,
      registrationEndpoint: `${ISSUER}/register`,
      sendsIssuer: true,
    });
  });

  it('refuses another issuer, even one that differs by a slash', () => {
    expect(() => parseAuthorizationServer(document, 'https://evil.example.test')).toThrow('issuer');
    expect(() => parseAuthorizationServer(document, `${ISSUER}/`)).toThrow('issuer');
  });

  it.each([undefined, [], ['plain']])('refuses PKCE methods %j', (methods) => {
    const candidate = { ...document, code_challenge_methods_supported: methods };
    expect(() => parseAuthorizationServer(candidate, ISSUER)).toThrow('PKCE');
  });

  it('follows the RFC 9207 table for iss', () => {
    const quiet = { issuer: ISSUER, sendsIssuer: false };
    const promised = { issuer: ISSUER, sendsIssuer: true };
    expect(() => {
      assertResponseIssuer(quiet, undefined);
      assertResponseIssuer(quiet, ISSUER);
      assertResponseIssuer(promised, ISSUER);
      assertResponseIssuer({ sendsIssuer: false }, 'anything');
    }).not.toThrow();
    for (const [expected, received] of [
      [promised, undefined],
      [promised, `${ISSUER}/`],
      [quiet, 'https://evil.example.test'],
    ] as const) {
      expect(() => {
        assertResponseIssuer(expected, received);
      }).toThrow('expected authorization server');
    }
  });
});

describe('client registration', () => {
  const request = {
    issuer: ISSUER,
    redirectUri: 'http://127.0.0.1:1/cb',
    authMethod: 'none',
  } as const;

  it('describes a native public client', () => {
    const body: unknown = JSON.parse(
      registrationBody({
        redirectUri: request.redirectUri,
        scopes: ['a', 'b'],
        authMethod: 'none',
      }),
    );
    expect(body).toMatchObject({
      application_type: 'native',
      redirect_uris: [request.redirectUri],
      grant_types: ['authorization_code', 'refresh_token'],
      token_endpoint_auth_method: 'none',
      scope: 'a b',
    });
  });

  it('picks a secret only when the server takes nothing else', () => {
    expect(preferredAuthMethod(undefined)).toBe('none');
    expect(preferredAuthMethod(['client_secret_basic', 'none'])).toBe('none');
    expect(preferredAuthMethod(['client_secret_post'])).toBe('client_secret_post');
    expect(() => preferredAuthMethod(['private_key_jwt'])).toThrow('no client authentication');
  });

  it('keeps no secret a public client does not need, and no registration token', () => {
    const client = parseRegistration(
      {
        client_id: 'c1',
        client_secret: 'value-one',
        token_endpoint_auth_method: 'none',
        registration_access_token: 'value-two',
      },
      request,
    );
    expect(JSON.stringify(client)).not.toMatch(/value-/u);
  });

  it('keeps a needed secret with its expiry, and stops using it afterwards', () => {
    const client = parseRegistration(
      { client_id: 'c1', client_secret: 'value-one', client_secret_expires_at: 10 },
      request,
    );
    expect(client).toMatchObject({ clientSecret: 'value-one', authMethod: 'client_secret_basic' });
    expect(isClientUsable(client, ISSUER, 9_999)).toBe(true);
    expect(isClientUsable(client, ISSUER, 10_000)).toBe(false);
    expect(isClientUsable(client, 'https://other.example.test', 0)).toBe(false);
  });

  it.each([
    undefined,
    {},
    { client_id: '' },
    { client_id: 'c\nd' },
    { client_id: 'c'.repeat(5_000) },
    { client_id: 'c', token_endpoint_auth_method: 'private_key_jwt' },
    { client_id: 'c', token_endpoint_auth_method: 'client_secret_post' },
  ])('refuses the answer %#', (candidate) => {
    expect(() => parseRegistration(candidate, request)).toThrow('registration');
  });

  it('never repeats a secret in the error about a bad answer', () => {
    const attempt = (): unknown =>
      parseRegistration({ client_id: 7, client_secret: 'value-one' }, request);
    expect(attempt).toThrow(/^MCP client registration answer is not valid$/u);
  });

  it('repeats only the error codes of RFC 7591', () => {
    expect(registrationErrorCode({ error: 'invalid_redirect_uri' })).toBe('invalid_redirect_uri');
    expect(registrationErrorCode({ error: 'visit https://evil.test' })).toBeUndefined();
  });

  it('authenticates the way the client was registered', () => {
    const base = { clientId: 'c:1', clientSecret: 'a b' };
    expect(clientAuthentication({ ...base, authMethod: 'client_secret_basic' })).toEqual({
      headers: { Authorization: `Basic ${Buffer.from('c%3A1:a+b').toString('base64')}` },
      parameters: {},
    });
    expect(clientAuthentication({ ...base, authMethod: 'client_secret_post' }).parameters).toEqual({
      client_id: 'c:1',
      client_secret: 'a b',
    });
    expect(clientAuthentication({ ...base, authMethod: 'none' }).parameters).toEqual({
      client_id: 'c:1',
    });
  });

  it('stores a client per server URL and issuer', () => {
    const server: McpHttpServerConfig = {
      name: 'r',
      origin: 'user',
      transport: 'http',
      url: SERVER,
      headers: {},
    };
    const keys = new Set([
      clientSecretKey(server, ISSUER),
      clientSecretKey(server, 'https://other.example.test'),
      clientSecretKey({ ...server, url: 'https://mcp.example.test/v2' }, ISSUER),
    ]);
    expect(keys.size).toBe(3);
  });
});

describe('scopes and configuration', () => {
  it('joins scopes without repeats and finds the missing ones', () => {
    expect(unionScopes(['a', 'b'], ['b', 'c', 'd e', '"'])).toEqual(['a', 'b', 'c']);
    expect(unionScopes(Array.from({ length: 80 }, (_, index) => `s${String(index)}`))).toHaveLength(
      50,
    );
    expect(missingScopes(['a'], ['a', 'b'])).toEqual(['b']);
  });

  it('accepts an oauth block without a client id', () => {
    const config = { servers: { r: { url: SERVER, oauth: {} } } };
    expect(mcpConfigFileSchema.safeParse(config).success).toBe(true);
    expect(parseMcpConfig(config, 'user').servers[0]).toMatchObject({ oauth: { scopes: [] } });
  });
});
