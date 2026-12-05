import { describe, expect, it } from 'vitest';

import { mcpServerFingerprint } from '../../src/core/mcp/mcp-fingerprint';

import type { McpHttpServerConfig, McpStdioServerConfig } from '../../src/core/mcp/mcp.types';

function stdioConfig(overrides: Partial<McpStdioServerConfig> = {}): McpStdioServerConfig {
  return {
    name: 'local-tools',
    origin: 'user',
    transport: 'stdio',
    command: 'node',
    args: ['server.js'],
    env: { NODE_ENV: 'production' },
    ...overrides,
  };
}

function httpConfig(overrides: Partial<McpHttpServerConfig> = {}): McpHttpServerConfig {
  return {
    name: 'remote-tools',
    origin: 'workspace',
    transport: 'http',
    url: 'https://example.test/mcp',
    headers: { Authorization: 'Bearer token' },
    ...overrides,
  };
}

describe('mcpServerFingerprint', () => {
  it('produces the same fingerprint for the same config called twice', () => {
    const config = stdioConfig();

    expect(mcpServerFingerprint(config)).toBe(mcpServerFingerprint(config));
    expect(mcpServerFingerprint(stdioConfig())).toBe(mcpServerFingerprint(stdioConfig()));
  });

  it('produces the same fingerprint when top-level keys are inserted in a different order', () => {
    const inOrder: McpStdioServerConfig = {
      name: 'local-tools',
      origin: 'user',
      transport: 'stdio',
      command: 'node',
      args: ['server.js'],
      env: { NODE_ENV: 'production' },
    };
    const reordered: McpStdioServerConfig = {
      env: { NODE_ENV: 'production' },
      args: ['server.js'],
      command: 'node',
      transport: 'stdio',
      origin: 'user',
      name: 'local-tools',
    };

    expect(mcpServerFingerprint(inOrder)).toBe(mcpServerFingerprint(reordered));
  });

  it('produces the same fingerprint when a nested object (env) has keys in a different order', () => {
    const inOrder = stdioConfig({ env: { ALPHA: '1', BETA: '2' } });
    const reordered = stdioConfig({ env: { BETA: '2', ALPHA: '1' } });

    expect(mcpServerFingerprint(inOrder)).toBe(mcpServerFingerprint(reordered));
  });

  it('produces the same fingerprint when nested headers have keys in a different order', () => {
    const inOrder = httpConfig({ headers: { Authorization: 'Bearer token', 'X-Trace': 'abc' } });
    const reordered = httpConfig({ headers: { 'X-Trace': 'abc', Authorization: 'Bearer token' } });

    expect(mcpServerFingerprint(inOrder)).toBe(mcpServerFingerprint(reordered));
  });

  it('produces the same fingerprint when a doubly-nested object (oauth) has keys reordered', () => {
    const inOrder = httpConfig({
      oauth: {
        clientId: 'client-1',
        scopes: ['read', 'write'],
        authorizationEndpoint: 'https://example.test/authorize',
        tokenEndpoint: 'https://example.test/token',
      },
    });
    const reordered = httpConfig({
      oauth: {
        tokenEndpoint: 'https://example.test/token',
        authorizationEndpoint: 'https://example.test/authorize',
        scopes: ['read', 'write'],
        clientId: 'client-1',
      },
    });

    expect(mcpServerFingerprint(inOrder)).toBe(mcpServerFingerprint(reordered));
  });

  it('produces a different fingerprint for a different command', () => {
    const a = stdioConfig({ command: 'node' });
    const b = stdioConfig({ command: 'python' });

    expect(mcpServerFingerprint(a)).not.toBe(mcpServerFingerprint(b));
  });

  it('produces a different fingerprint for different args', () => {
    const a = stdioConfig({ args: ['server.js'] });
    const b = stdioConfig({ args: ['server.js', '--verbose'] });

    expect(mcpServerFingerprint(a)).not.toBe(mcpServerFingerprint(b));
  });

  it('produces a different fingerprint for different env values', () => {
    const a = stdioConfig({ env: { NODE_ENV: 'production' } });
    const b = stdioConfig({ env: { NODE_ENV: 'development' } });

    expect(mcpServerFingerprint(a)).not.toBe(mcpServerFingerprint(b));
  });

  it('handles an empty env object', () => {
    const config = stdioConfig({ env: {} });

    expect(mcpServerFingerprint(config)).toBe(mcpServerFingerprint(stdioConfig({ env: {} })));
  });

  it('does not collide an empty env with a config that has no cwd set', () => {
    const withoutCwd = stdioConfig({ env: {} });
    const withCwd = stdioConfig({ env: {}, cwd: '/workspace' });

    expect(mcpServerFingerprint(withoutCwd)).not.toBe(mcpServerFingerprint(withCwd));
  });

  it('treats an explicit undefined optional field the same as an absent one', () => {
    const absent = httpConfig({
      oauth: { clientId: 'client-1', scopes: ['read'] },
    });
    const explicitUndefined = httpConfig({
      oauth: { clientId: 'client-1', scopes: ['read'], authorizationEndpoint: undefined },
    });

    expect(mcpServerFingerprint(absent)).toBe(mcpServerFingerprint(explicitUndefined));
  });

  it('produces a different fingerprint when an optional field (cwd) is added', () => {
    const withoutCwd = stdioConfig();
    const withCwd = stdioConfig({ cwd: '/workspace' });

    expect(mcpServerFingerprint(withoutCwd)).not.toBe(mcpServerFingerprint(withCwd));
  });

  it('produces a different fingerprint for a different transport with otherwise similar shape', () => {
    const stdio = stdioConfig();
    const http = httpConfig();

    expect(mcpServerFingerprint(stdio)).not.toBe(mcpServerFingerprint(http));
  });
});
