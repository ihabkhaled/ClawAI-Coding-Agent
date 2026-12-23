import { beforeEach, describe, expect, it, vi } from 'vitest';

const editor = vi.hoisted(() => ({
  showWarningMessage: vi.fn<(...args: unknown[]) => Promise<string | undefined>>(),
  showInputBox: vi.fn<(...args: unknown[]) => Promise<string | undefined>>(),
  trust: { isTrusted: true },
}));

vi.mock('vscode', () => ({
  window: { showWarningMessage: editor.showWarningMessage, showInputBox: editor.showInputBox },
  workspace: editor.trust,
  l10n: {
    t: (message: string, ...values: string[]) =>
      message.replace(/\{(\d)\}/gu, (_match, index: string) => values[Number(index)] ?? ''),
  },
}));

import { mcpConfigFileSchema } from '../../src/core/mcp/mcp-config';
import { mcpRedirectAddress } from '../../src/core/mcp/mcp-oauth';
import { typedSecretKey } from '../../src/core/mcp/mcp-oauth-registration';
import { askMcpClientSecret, confirmMcpSignIn } from '../../src/services/mcp-oauth-service-consent';
import {
  ISSUER,
  MOVED,
  RESOURCE_URL,
  harness,
  json,
  resource,
  server,
  standard,
} from '../helpers/mcp-oauth-harness';

import type { McpHttpServerConfig, McpOAuthConfig } from '../../src/core/mcp/mcp.types';
import type {
  McpClientSecretRequest,
  McpOAuthDependencies,
  McpSignInRequest,
} from '../../src/services/mcp-oauth-service.types';

/** A provider whose own metadata breaks the issuer rule, so both endpoints are written down. */
const AUTHORIZE = 'https://accounts.example.test/o/authorize';
const TOKEN = 'https://tokens.example.test/token';
const SECRET = 'typed-value-1';

const written = (extra: Partial<McpOAuthConfig> = {}): McpHttpServerConfig => ({
  ...server,
  oauth: {
    clientId: 'own-client',
    authorizationEndpoint: AUTHORIZE,
    tokenEndpoint: TOKEN,
    scopes: ['mail'],
    ...extra,
  },
});

const granted = () => json({ access_token: 'granted', refresh_token: 'r1', expires_in: 3600 });

describe('a provider with its own client and written endpoints', () => {
  it('refuses the metadata whose issuer differs by a slash, and works with endpoints', async () => {
    const slash = harness({
      ...standard(),
      [RESOURCE_URL]: resource(`${ISSUER}/`),
    });
    await expect(slash.provider.renew()).rejects.toThrow('different issuer');

    const h = harness({ [TOKEN]: granted }, {}, {}, written());
    await expect(h.provider.renew()).resolves.toBe('granted');
    expect(h.requests.map(({ url }) => url)).toEqual([TOKEN]);
    expect(h.opened[0]?.searchParams.get('client_id')).toBe('own-client');
    expect(h.form(TOKEN).get('resource')).toBe(server.url);
  });

  it('uses a fixed callback port, and shows the address to register', async () => {
    const confirm = vi.fn((_request: McpSignInRequest) => Promise.resolve(true));
    const h = harness(
      { [TOKEN]: granted },
      { confirmSignIn: confirm },
      {},
      written({ callbackPort: 43_110 }),
    );
    await h.provider.renew();
    const address = mcpRedirectAddress(43_110);
    expect(address).toBe('http://127.0.0.1:43110/auth/callback');
    expect(h.opened[0]?.searchParams.get('redirect_uri')).toBe(address);
    expect(confirm.mock.calls[0]?.[0].redirectUri).toBe(address);
  });

  it('says so when the fixed port is taken, and never picks another', async () => {
    const taken = Object.assign(new Error('listen'), { code: 'EADDRINUSE' });
    const open = vi.fn(() => Promise.reject(taken));
    const h = harness({}, { callbacks: { open } }, {}, written({ callbackPort: 43_110 }));
    await expect(h.provider.renew()).rejects.toThrow('Port 43110');
    expect(open).toHaveBeenCalledTimes(1);
  });
});

describe('a typed client secret', () => {
  const target = written({ clientSecretRequired: true });
  const typed = (value: string | undefined = SECRET) =>
    vi.fn((_request: McpClientSecretRequest) => Promise.resolve(value));

  it('is asked for once, sent only to the token endpoint, and kept in secret storage', async () => {
    const ask = typed();
    const h = harness({ [TOKEN]: granted }, { askClientSecret: ask }, {}, target);
    await h.provider.renew();
    await h.provider.renew();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask.mock.calls[0]?.[0]).toMatchObject({ tokenHost: 'tokens.example.test' });
    const basic = `Basic ${Buffer.from(`own-client:${SECRET}`).toString('base64')}`;
    for (const { url, init } of h.requests) {
      expect(url).toBe(TOKEN);
      expect(new Headers(init.headers).get('authorization')).toBe(basic);
    }
    expect(String(h.opened[0])).not.toContain(SECRET);
    expect([...h.secrets].filter(([, value]) => value.includes(SECRET))).toEqual([
      [typedSecretKey(target, target.oauth ?? { scopes: [] }, undefined), SECRET],
    ]);
  });

  it('is not found for another token endpoint, issuer, client or server', () => {
    const key = (config: McpHttpServerConfig, issuer?: string) =>
      typedSecretKey(config, config.oauth ?? { scopes: [] }, issuer);
    const keys = [
      key(target),
      key(target, ISSUER),
      key(written({ clientSecretRequired: true, tokenEndpoint: `${MOVED}/token` })),
      key(written({ clientSecretRequired: true, clientId: 'other' })),
      key({ ...target, url: 'https://mcp.example.test/other' }),
      key({ ...target, origin: 'workspace' }),
    ];
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('is asked for again after a refusal, and is in no error', async () => {
    const ask = typed();
    const refuse = () => json({ error: 'invalid_client', echo: SECRET }, 401);
    const h = harness({ [TOKEN]: refuse }, { askClientSecret: ask }, {}, target);
    await expect(h.provider.renew()).rejects.toThrow(/^MCP token endpoint answered HTTP 401$/u);
    expect(h.secrets.size).toBe(0);
    await expect(h.provider.renew()).rejects.toThrow('HTTP 401');
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('opens no browser when the user backs out, types nonsense, or cannot be asked', async () => {
    const run = (ask: McpOAuthDependencies['askClientSecret']) =>
      harness({ [TOKEN]: granted }, { askClientSecret: ask }, {}, target);
    const cancelled = run(() => Promise.resolve(undefined));
    await expect(cancelled.provider.renew()).resolves.toBeUndefined();
    const nonsense = run(typed('two words here'));
    await expect(nonsense.provider.renew()).rejects.toThrow(/^(?!.*two words)/u);
    const silent = run(undefined);
    await expect(silent.provider.renew()).rejects.toThrow('client secret');
    for (const h of [cancelled, nonsense, silent]) expect(h.opened).toEqual([]);
  });

  it('may not be written in the configuration', () => {
    const entry = (oauth: Record<string, unknown>) => ({
      servers: { r: { url: server.url, oauth } },
    });
    const valid = entry({ clientId: 'c', clientSecretRequired: true, callbackPort: 43_110 });
    expect(mcpConfigFileSchema.safeParse(valid).success).toBe(true);
    for (const oauth of [
      { clientId: 'c', clientSecret: SECRET },
      { clientId: 'c', clientSecretRequired: SECRET },
      { clientId: 'c', callbackPort: 80 },
    ]) {
      expect(mcpConfigFileSchema.safeParse(entry(oauth)).success).toBe(false);
    }
  });
});

describe('the questions in the editor', () => {
  const request = {
    server: 'remote',
    url: `${server.url}?key=hidden-part`,
    signInHost: 'auth.example.test',
    redirectUri: mcpRedirectAddress(43_110),
    addedScopes: ['write', 'admin'],
  };

  beforeEach(() => {
    editor.showWarningMessage.mockReset();
    editor.showInputBox.mockReset();
    editor.trust.isTrusted = true;
  });

  it('shows the host, the scopes and the redirect address, and takes only the button', async () => {
    editor.showWarningMessage.mockResolvedValueOnce('Continue to sign-in');
    await expect(confirmMcpSignIn(request)).resolves.toBe(true);
    const shown = JSON.stringify(editor.showWarningMessage.mock.calls[0]);
    expect(shown).toContain('"modal":true');
    for (const part of ['auth.example.test', 'write, admin', request.redirectUri]) {
      expect(shown).toContain(part);
    }
    expect(shown).not.toContain('hidden-part');
    editor.showWarningMessage.mockResolvedValueOnce(undefined);
    await expect(confirmMcpSignIn({ ...request, addedScopes: [] })).resolves.toBe(false);
  });

  it('asks for the secret in a password box, never for an untrusted workspace', async () => {
    const asked = { server, clientId: 'own-client', tokenHost: 'tokens.example.test' };
    editor.showInputBox.mockResolvedValueOnce(SECRET);
    await expect(askMcpClientSecret(asked)).resolves.toBe(SECRET);
    expect(editor.showInputBox.mock.calls[0]?.[0]).toMatchObject({ password: true });
    editor.trust.isTrusted = false;
    await expect(
      askMcpClientSecret({ ...asked, server: { ...server, origin: 'workspace' } }),
    ).rejects.toThrow('not trusted');
    expect(editor.showInputBox).toHaveBeenCalledTimes(1);
  });
});
