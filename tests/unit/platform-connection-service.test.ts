import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/core/platforms/platform-catalog', async () => {
  const { platformFixtures } = await import('./platform-connection.helpers');
  return {
    PLATFORM_CATALOG: platformFixtures,
    findPlatform: (id: string) => platformFixtures.find((entry) => entry.id === id),
  };
});

import { tokenSecretKey } from '../../src/core/mcp/mcp-oauth';
import {
  MCP_OAUTH_CLIENT_SECRET_PREFIX,
  MCP_OAUTH_TYPED_SECRET_PREFIX,
} from '../../src/core/mcp/mcp-oauth.constants';
import { buildPlatformServer } from '../../src/core/platforms/platform-server';
import { PlatformConnectionService } from '../../src/services/platform-connection-service';
import {
  forgetPlatformSignIn,
  hasPlatformSignIn,
} from '../../src/services/platform-connection-sign-in';

import { hostedPlatform, localPlatform, memorySecrets } from './platform-connection.helpers';

import type { PlatformEntry } from '../../src/core/platforms/platform-catalog.types';

function build(entry: PlatformEntry, values: Record<string, string> = {}) {
  const built = buildPlatformServer(entry, values);
  if (!built.ok) throw new Error(built.problem);
  return built;
}

const hosted = build(hostedPlatform, { site: 'acme' });
const local = build(localPlatform);

interface World {
  setting: unknown;
  policy: unknown;
  trusted: boolean;
  signedIn: boolean;
}

const world: World = { setting: undefined, policy: undefined, trusted: true, signedIn: true };
const write = vi.fn(async (value: unknown): Promise<void> => {
  world.setting = value;
});
const forget = vi.fn(async (): Promise<void> => undefined);
const service = new PlatformConnectionService({
  readSetting: () => world.setting,
  writeSetting: write,
  organizationPolicy: () => world.policy,
  workspaceTrusted: () => world.trusted,
  isSignedIn: async () => world.signedIn,
  forgetSignIn: forget,
});

const connectHosted = () => service.connect(hostedPlatform, hosted.setting, hosted.server);

beforeEach(() => {
  Object.assign(world, { setting: undefined, policy: undefined, trusted: true, signedIn: true });
  write.mockClear();
  forget.mockReset();
  forget.mockResolvedValue(undefined);
});

describe('connecting', () => {
  it('adds one entry and keeps everything the user already had', async () => {
    const mine = { command: 'node', args: ['mine.js'] };
    const old = { url: 'https://old.example.com/mcp' };
    world.setting = { servers: { mine }, mcpServers: { old } };
    await expect(connectHosted()).resolves.toBeUndefined();
    expect(world.setting).toEqual({
      servers: { mine, 'hosted-demo': hosted.setting },
      mcpServers: { old },
    });
  });

  it.each(['servers', 'mcpServers'])('never replaces a server of that name in %s', async (key) => {
    world.setting = { [key]: { 'hosted-demo': { url: 'https://mine.example.com/mcp' } } };
    await expect(connectHosted()).resolves.toEqual({ code: 'name-taken' });
    expect(write).not.toHaveBeenCalled();
  });

  it('says so when it is already connected', async () => {
    await connectHosted();
    await expect(connectHosted()).resolves.toEqual({ code: 'already-connected' });
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('refuses at the server cap', async () => {
    const server = { url: 'https://mine.example.com/mcp' };
    const names = Array.from({ length: 32 }, (_value, index) => `s${String(index)}`);
    world.setting = { servers: Object.fromEntries(names.map((name) => [name, server])) };
    await expect(connectHosted()).resolves.toEqual({ code: 'full' });
    expect(write).not.toHaveBeenCalled();
  });

  it('leaves a setting it cannot read alone', async () => {
    world.setting = { servers: { mine: { nonsense: true } } };
    await expect(connectHosted()).resolves.toMatchObject({ code: 'setting-invalid' });
    expect(write).not.toHaveBeenCalled();
  });

  it('refuses a local server in an untrusted workspace, and allows a hosted one', async () => {
    world.trusted = false;
    await expect(service.connect(localPlatform, local.setting, local.server)).resolves.toEqual({
      code: 'untrusted',
    });
    await expect(connectHosted()).resolves.toBeUndefined();
  });

  it.each([
    ['a deny rule', { deny: [{ url: 'https://acme.example.com/*', reason: 'Not here.' }] }],
    ['an allow list without it', { allow: [{ name: 'other' }] }],
    ['a policy that cannot be read', { allow: 'everything' }],
  ])('obeys %s of the organization', async (_name, policy) => {
    world.policy = policy;
    await expect(connectHosted()).resolves.toMatchObject({ code: 'policy' });
    expect(write).not.toHaveBeenCalled();
  });
});

describe('listing', () => {
  it('shows catalogue platforms only, and tells an edited one apart', async () => {
    world.setting = {
      servers: {
        mine: { command: 'node' },
        'hosted-demo': hosted.setting,
        'local-demo': { ...local.setting, args: ['-y', 'other@9.9.9'] },
      },
    };
    const { connections } = await service.list();
    expect(connections.map(({ entry, edited, status }) => [entry.id, edited, status.kind])).toEqual(
      [
        ['hosted-demo', false, 'ready'],
        ['local-demo', true, 'ready'],
      ],
    );
  });

  it('shows a missing sign-in, and a refusal before that', async () => {
    await connectHosted();
    world.signedIn = false;
    expect((await service.list()).connections[0]?.status).toEqual({ kind: 'sign-in-needed' });
    world.policy = { deny: [{ name: '*' }] };
    expect((await service.list()).connections[0]?.status.kind).toBe('refused');
  });

  it('reports a setting it cannot read', async () => {
    world.setting = { nonsense: {} };
    const report = await service.list();
    expect(report.connections).toEqual([]);
    expect(report.settingError).toContain('invalid');
  });
});

describe('disconnecting', () => {
  it('forgets the sign-in and removes only that entry', async () => {
    const mine = { url: 'https://mine.example.com/mcp' };
    world.setting = { servers: { mine } };
    await connectHosted();
    await expect(service.disconnect(hosted.server)).resolves.toBe(true);
    expect(forget).toHaveBeenCalledWith(hosted.server);
    expect(world.setting).toEqual({ servers: { mine } });
  });

  it('keeps the entry when the sign-in could not be deleted, so it can be tried again', async () => {
    await connectHosted();
    forget.mockRejectedValue(new Error('locked'));
    await expect(service.disconnect(hosted.server)).rejects.toThrow('locked');
    expect((await service.list()).connections).toHaveLength(1);
  });

  it('touches nothing when the entry is no longer the one shown', async () => {
    world.setting = { servers: { 'hosted-demo': { url: 'https://other.example.com/mcp' } } };
    await expect(service.disconnect(hosted.server)).resolves.toBe(false);
    expect(forget).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });
});

describe('the saved sign-in', () => {
  const tokens = { has: vi.fn(async () => true), delete: vi.fn(async () => undefined) };

  it('deletes the tokens and the registered client of this server only', async () => {
    if (hosted.server.transport !== 'http') throw new Error('transport');
    const own = tokenSecretKey(hosted.server);
    const client = `${MCP_OAUTH_CLIENT_SECRET_PREFIX}hosted-demo.0123456789abcdef`;
    const typed = `${MCP_OAUTH_TYPED_SECRET_PREFIX}hosted-demo.0123456789abcdef`;
    const others = [
      `${MCP_OAUTH_CLIENT_SECRET_PREFIX}hosted-demo.two.0123456789abcdef`,
      'clawai.session',
    ];
    const secrets = memorySecrets([own, client, typed, ...others]);
    await expect(hasPlatformSignIn(hosted.server, secrets, tokens)).resolves.toBe(true);
    await forgetPlatformSignIn(hosted.server, secrets, tokens);
    await expect(secrets.keys()).resolves.toEqual(others);
    await expect(hasPlatformSignIn(hosted.server, secrets, tokens)).resolves.toBe(false);
    expect(tokens.delete).not.toHaveBeenCalled();
  });

  it('uses the token store for a server that takes a pasted token', async () => {
    const secrets = memorySecrets([]);
    await expect(hasPlatformSignIn(local.server, secrets, tokens)).resolves.toBe(true);
    await forgetPlatformSignIn(local.server, secrets, tokens);
    expect(tokens.delete).toHaveBeenCalledWith(local.server);
  });
});
