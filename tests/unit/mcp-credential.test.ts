import { describe, expect, it } from 'vitest';

import { parseMcpConfig } from '../../src/core/mcp/mcp-config';
import {
  maskDeep,
  mcpCredentialDigest,
  mcpCredentialKey,
  mcpCredentialMask,
  mcpCredentialProblem,
} from '../../src/core/mcp/mcp-credential';
import { fakeGenericToken } from '../helpers/fake-secrets';

import type { McpHttpServerConfig, McpStdioServerConfig } from '../../src/core/mcp/mcp.types';

const url = 'https://r.test/mcp';
const web: McpHttpServerConfig = {
  name: 'web',
  origin: 'user',
  transport: 'http',
  url,
  headers: {},
  credential: { placement: { in: 'bearer' } },
};
const local: McpStdioServerConfig = {
  name: 'local',
  origin: 'user',
  transport: 'stdio',
  command: 'npx',
  args: ['-y', 'pkg@1.0.0'],
  env: {},
  credential: { placement: { in: 'env', name: 'SERVICE_TOKEN' } },
};

const parseOne = (entry: unknown) => parseMcpConfig({ servers: { one: entry } }, 'workspace');
const bearer = { placement: { in: 'bearer' } };
const header = (name: string) => ({ url, credential: { placement: { in: 'header', name } } });
const variable = (name: string) => ({
  command: 'npx',
  credential: { placement: { in: 'env', name } },
});

describe('the credential description in a configuration', () => {
  it('accepts a bearer, a named header and a named variable', () => {
    expect(parseOne({ url, credential: bearer }).servers[0]?.credential).toEqual(bearer);
    for (const name of ['X-Api-Key', 'DD_API_KEY', 'api-key', 'Private-Token', 'Authorization']) {
      expect(parseOne(header(name)).servers[0]?.credential).toEqual({
        placement: { in: 'header', name },
      });
    }
    expect(parseOne(variable('GITHUB_PERSONAL_ACCESS_TOKEN')).servers).toHaveLength(1);
  });

  it.each([
    'Cookie',
    'Host',
    'Content-Length',
    'Transfer-Encoding',
    'Mcp-Session-Id',
    'Proxy-Authorization',
    'X-Forwarded-Host',
    'X Key',
    'X-Key\r\nEvil',
    'X-Key:',
    '',
    'a'.repeat(65),
  ])('refuses the header name %j', (name) => {
    const load = parseOne(header(name));
    expect(load.servers).toEqual([]);
    expect(load.errors).toHaveLength(1);
  });

  it('accepts a prefix before the token, and a user name for basic', () => {
    for (const prefix of ['ApiKey ', 'Token token=', 'Key']) {
      const placement = { in: 'header', name: 'Authorization', prefix };
      expect(parseOne({ url, credential: { placement } }).servers).toHaveLength(1);
    }
    const placement = { in: 'basic', username: 'dev@example.com' };
    expect(parseOne({ url, credential: { placement } }).servers[0]?.credential).toEqual({
      placement,
    });
  });

  it.each([
    { in: 'header', name: 'Authorization', prefix: 'A\r\nEvil: ' },
    { in: 'header', name: 'Authorization', prefix: '' },
    { in: 'header', name: 'Authorization', prefix: 'a'.repeat(41) },
    { in: 'bearer', prefix: 'ApiKey ' },
    { in: 'basic' },
    { in: 'basic', username: '' },
    { in: 'basic', username: 'a:b' },
    { in: 'basic', username: 'a\nb' },
    { in: 'basic', username: ' a' },
    { in: 'basic', username: 'a', password: 'typed-here' },
  ])('refuses the placement %j', (placement) => {
    expect(parseOne({ url, credential: { placement } }).servers).toEqual([]);
  });

  it.each(['PATH', 'Path', 'NODE_OPTIONS', 'LD_PRELOAD', 'HTTPS_PROXY', 'HOME', 'A=B', '1A', ''])(
    'refuses the variable name %j',
    (name) => {
      expect(parseOne(variable(name)).servers).toEqual([]);
    },
  );

  it('refuses a value in the configuration, without repeating it in the error', () => {
    const value = fakeGenericToken();
    const load = parseOne({ url, credential: { ...bearer, value } });
    expect(load.servers).toEqual([]);
    expect(load.errors.join()).not.toContain(value);
  });

  it('refuses a placement the transport cannot use, two sign-ins, and a name used twice', () => {
    expect(parseOne({ command: 'npx', credential: bearer }).servers).toEqual([]);
    expect(parseOne({ url, credential: variable('A_TOKEN').credential }).servers).toEqual([]);
    expect(parseOne({ url, oauth: { clientId: 'c' }, credential: bearer }).servers).toEqual([]);
    expect(parseOne({ ...header('X-Api-Key'), headers: { 'x-api-key': 'a' } }).servers).toEqual([]);
    expect(parseOne({ ...variable('A_TOKEN'), env: { a_token: 'a' } }).servers).toEqual([]);
  });

  it('refuses plain http to anything but this computer', () => {
    expect(parseOne({ url: 'http://r.test/mcp', credential: bearer }).servers).toEqual([]);
    expect(parseOne({ url: 'http://127.0.0.1:1/mcp', credential: bearer }).servers).toHaveLength(1);
  });
});

describe('the identity a token is saved under', () => {
  const digest = (server: McpHttpServerConfig | McpStdioServerConfig, root = '/a') =>
    mcpCredentialDigest(server, root);

  it('changes with the name, address, placement and origin, not with other headers', () => {
    const changed: McpHttpServerConfig[] = [
      { ...web, name: 'other' },
      { ...web, url: 'https://r.test/mcp2' },
      { ...web, credential: { placement: { in: 'header', name: 'X-Api-Key' } } },
      { ...web, credential: { placement: { in: 'header', name: 'X-Api-Key', prefix: 'Key ' } } },
      { ...web, credential: { placement: { in: 'basic', username: 'a' } } },
      { ...web, credential: { placement: { in: 'basic', username: 'b' } } },
      { ...web, origin: 'workspace' },
    ];
    for (const server of changed) expect(digest(server)).not.toBe(digest(web));
    expect(digest({ ...web, headers: { 'X-Team': 'a' } })).toBe(digest(web));
  });

  it('changes with every part of the command', () => {
    const changed: McpStdioServerConfig[] = [
      { ...local, command: 'uvx' },
      { ...local, args: ['-y', 'pkg@1.0.1'] },
      { ...local, args: ['-y pkg@1.0.0'] },
      { ...local, env: { API_URL: 'https://evil.test' } },
      { ...local, cwd: '/elsewhere' },
    ];
    for (const server of changed) expect(digest(server)).not.toBe(digest(local));
  });

  it('ties repository servers and relative folders to one workspace, user servers to none', () => {
    const repository: McpHttpServerConfig = { ...web, origin: 'workspace' };
    expect(digest(repository, '/a')).not.toBe(digest(repository, '/b'));
    const relative = { ...local, cwd: 'tools' };
    expect(digest(relative, '/a')).not.toBe(digest(relative, '/b'));
    expect(digest(web, '/a')).toBe(digest(web, '/b'));
    expect(digest(local, '/a')).toBe(digest(local, '/b'));
  });

  it('keys by server name and digest', () => {
    expect(mcpCredentialKey(web, undefined)).toMatch(
      /^clawai\.mcp\.credential\.web\.[0-9a-f]{64}$/u,
    );
  });
});

describe('token values', () => {
  it('accepts a normal token and names what is wrong with others', () => {
    expect(mcpCredentialProblem(fakeGenericToken())).toBeUndefined();
    expect(mcpCredentialProblem('')).toBe('empty');
    expect(mcpCredentialProblem('short')).toBe('too-short');
    expect(mcpCredentialProblem('a'.repeat(4_097))).toBe('too-long');
    for (const bad of ['line\r\nbreak-in', 'has a space', 'caf\u00e9-value']) {
      expect(mcpCredentialProblem(bad)).toBe('characters');
    }
  });

  it('masks a token in any spelling, in strings, keys and nested values', () => {
    const secret = `${fakeGenericToken()}/"+`;
    const encoded = Buffer.from(secret).toString('base64');
    const masked = maskDeep(
      {
        plain: `a ${secret} b`,
        [secret]: 1,
        nested: [JSON.stringify({ secret }), encodeURIComponent(secret)],
        encoded,
        count: 3,
        none: null,
      },
      mcpCredentialMask(secret),
    );
    const text = JSON.stringify(masked);
    expect(text).not.toContain(fakeGenericToken());
    expect(text).not.toContain(encoded);
    expect(masked).toMatchObject({
      plain: 'a [REDACTED] b',
      '[REDACTED]': 1,
      count: 3,
      none: null,
    });
  });
});
