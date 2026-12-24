import { describe, expect, it } from 'vitest';

import { clientSecretKey, typedSecretKey } from '../../src/core/mcp/mcp-oauth-registration';

import type { McpHttpServerConfig, McpServerOrigin } from '../../src/core/mcp/mcp.types';

const AUTH = 'https://auth.example.test';
const MCP = 'https://mcp.example.test';

function http(name: string, url: string, origin: McpServerOrigin = 'user'): McpHttpServerConfig {
  return { name, url, origin, transport: 'http', headers: {} };
}

describe('clientSecretKey storage slot', () => {
  const alpha = http('alpha', `${MCP}/v1`);

  it('keeps the slot for a server url and issuer', () => {
    expect(clientSecretKey(alpha, AUTH)).toBe('clawai.mcp.oauth-client.alpha.016b856e8fad3a71');
  });

  it('changes the slot with the issuer', () => {
    expect(clientSecretKey(alpha, 'https://other.example.test')).toBe(
      'clawai.mcp.oauth-client.alpha.19b6aa7672c671e9',
    );
  });

  it('changes the slot with the server name and url', () => {
    expect(clientSecretKey(http('beta', `${MCP}/v2`), AUTH)).toBe(
      'clawai.mcp.oauth-client.beta.b0de31b1ef6a7231',
    );
  });

  it('keeps the slot for unicode input', () => {
    const unicode = http('señor-☃', `${MCP}/ü?q=日本`);
    expect(clientSecretKey(unicode, `${AUTH}/ß`)).toBe(
      'clawai.mcp.oauth-client.señor-☃.ddac53b25315ae38',
    );
  });

  it('keeps the slot for quotes and backslashes in the issuer', () => {
    expect(clientSecretKey(alpha, 'https://a.test/"x"\\')).toBe(
      'clawai.mcp.oauth-client.alpha.41e4c7392c24962b',
    );
  });
});

describe('typedSecretKey storage slot', () => {
  const alpha = http('alpha', `${MCP}/v1`);
  const prefix = 'clawai.mcp.oauth-secret.';
  const registered = { scopes: [], clientId: 'client-1' };

  it('keeps the slot for a client id and issuer', () => {
    expect(typedSecretKey(alpha, registered, AUTH)).toBe(
      `${prefix}alpha.1253c7557629a5d06eaf442d6b7438b9`,
    );
  });

  it('changes the slot with the origin', () => {
    const workspace = http('alpha', alpha.url, 'workspace');
    expect(typedSecretKey(workspace, registered, AUTH)).toBe(
      `${prefix}alpha.84fb5140c8a32f3a1bca936683cb4025`,
    );
  });

  it('keeps the slot when the issuer is undefined', () => {
    const plugin = http('alpha', alpha.url, 'plugin');
    expect(typedSecretKey(plugin, registered, undefined)).toBe(
      `${prefix}alpha.6d7f9ba6532b39fc6e7382e6b94d05e1`,
    );
  });

  it('changes the slot with both endpoints', () => {
    const configured = {
      scopes: ['read'],
      clientId: 'client-1',
      authorizationEndpoint: `${AUTH}/authorize`,
      tokenEndpoint: `${AUTH}/token`,
    };
    expect(typedSecretKey(alpha, configured, AUTH)).toBe(
      `${prefix}alpha.f743fcf6d2d7961ec89e3a816f018f50`,
    );
  });

  it('keeps the slot for unicode input', () => {
    const unicode = http('señor-☃', `${MCP}/ü`);
    expect(typedSecretKey(unicode, { scopes: [], clientId: 'cliënt-日本' }, `${AUTH}/ß`)).toBe(
      `${prefix}señor-☃.351150149104ab91ee0c2ff330cc482c`,
    );
  });

  it('keeps the slot with no client id, issuer or endpoints', () => {
    expect(typedSecretKey(alpha, { scopes: [] }, undefined)).toBe(
      `${prefix}alpha.fe19a6d6f26704109261ea7a39c13c65`,
    );
  });

  it('keeps the slot with only the authorization endpoint', () => {
    const partial = { ...registered, authorizationEndpoint: `${AUTH}/authorize` };
    expect(typedSecretKey(alpha, partial, undefined)).toBe(
      `${prefix}alpha.49b45cc4508bfd6fb457e443a1bab11c`,
    );
  });
});
