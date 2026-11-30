import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/core/network-address', async (importOriginal) => {
  const actual = await importOriginal<typeof NetworkAddress>();
  return {
    ...actual,
    // curl answers `*.localhost` with this machine itself, with no DNS at all: that
    // is the second, rebound answer. The guard is told the name is a public one.
    isPublicUrlHost: (host: string) => host === 'rebind.localhost' || actual.isPublicUrlHost(host),
    isPublicIpAddress: (address: string) =>
      address === '127.0.0.2' || actual.isPublicIpAddress(address),
  };
});

import { cloneGitMarketplace } from '../../src/infrastructure/plugin-git-clone';
import {
  answering,
  INTERNAL,
  PUBLIC_STAND_IN,
  startRebindingPair,
  type RebindingPair,
} from '../helpers/rebinding';

import type * as NetworkAddress from '../../src/core/network-address';

/** The real git, cloning against loopback servers, with the user's git config replaced. */

const NAME = 'rebind.localhost';
const ENVIRONMENT = ['HOME', 'USERPROFILE', 'XDG_CONFIG_HOME'] as const;

let pair: RebindingPair;
let home: string;
let saved: (string | undefined)[];

beforeEach(async () => {
  pair = await startRebindingPair();
  home = await mkdtemp(path.join(tmpdir(), 'git-pin-'));
  saved = ENVIRONMENT.map((name) => process.env[name]);
  for (const name of ENVIRONMENT) process.env[name] = home;
});

afterEach(async () => {
  for (const [index, name] of ENVIRONMENT.entries()) {
    const value = saved[index];
    if (value === undefined) Reflect.deleteProperty(process.env, name);
    else process.env[name] = value;
  }
  await pair.close();
  await rm(home, { recursive: true, force: true, maxRetries: 5 });
});

const cloneUrl = (): string => `https://${NAME}:${String(pair.port)}/m.git`;

const clone = (answers: readonly (readonly string[])[]) =>
  cloneGitMarketplace(
    path.join(home, 'clones'),
    { kind: 'git', url: cloneUrl() },
    { lookup: answering({ [NAME]: answers }) },
  );

const userGitConfig = (text: string): Promise<void> =>
  writeFile(path.join(home, '.gitconfig'), text);

/** A company proxy: records what it is asked to tunnel to, and refuses. */
async function startCompanyProxy() {
  const asked: string[] = [];
  const server = net.createServer((socket) => {
    socket.on('error', () => socket.destroy());
    socket.once('data', (data) => {
      asked.push(data.toString('latin1').split('\r\n')[0] ?? '');
      socket.end('HTTP/1.1 403 Forbidden\r\ncontent-length: 0\r\n\r\n');
    });
  });
  await new Promise<void>((done) => server.listen(0, INTERNAL, done));
  const address = server.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;
  return {
    asked,
    address: `http://${INTERNAL}:${String(port)}`,
    close: () =>
      new Promise<void>((done) => {
        server.close(() => {
          done();
        });
      }),
  };
}

describe('git marketplace clone', () => {
  it('makes git connect to the judged address, with the TLS name unchanged', async () => {
    await expect(clone([[PUBLIC_STAND_IN]])).rejects.toMatchObject({ code: 'unreachable' });
    expect(pair.internal).toEqual({ connections: 0, received: '' });
    expect(pair.public.connections).toBeGreaterThan(0);
    expect(pair.public.received).toContain(NAME);
  }, 60_000);

  it('opens nothing when the name turns private after the first check', async () => {
    await expect(clone([[PUBLIC_STAND_IN], [INTERNAL]])).rejects.toMatchObject({
      code: 'invalid-source',
    });
    expect([pair.public.connections, pair.internal.connections]).toEqual([0, 0]);
  }, 60_000);

  it('stays pinned when the user config says this host takes no proxy', async () => {
    const company = await startCompanyProxy();
    await userGitConfig(
      `[http]\n\tproxy = ${company.address}\n[http "${cloneUrl()}"]\n\tproxy = ""\n`,
    );
    await expect(clone([[PUBLIC_STAND_IN]])).rejects.toMatchObject({ code: 'unreachable' });
    expect(company.asked).toEqual([]);
    expect(pair.internal.connections).toBe(0);
    expect(pair.public.connections).toBeGreaterThan(0);
    await company.close();
  }, 60_000);

  it("keeps the user's own git proxy, which then resolves the name", async () => {
    const company = await startCompanyProxy();
    await userGitConfig(`[http]\n\tproxy = ${company.address}\n`);
    await expect(clone([[PUBLIC_STAND_IN]])).rejects.toMatchObject({ code: 'unreachable' });
    expect(company.asked[0]).toBe(`CONNECT ${NAME}:${String(pair.port)} HTTP/1.1`);
    expect([pair.public.connections, pair.internal.connections]).toEqual([0, 0]);
    await company.close();
  }, 60_000);

  it('refuses a clone the user config rewrites to a transport that cannot be pinned', async () => {
    await userGitConfig(
      `[url "ssh://git@${INTERNAL}:${String(pair.port)}/"]\n\tinsteadOf = https://${NAME}:${String(pair.port)}/\n`,
    );
    await expect(clone([[PUBLIC_STAND_IN]])).rejects.toMatchObject({ code: 'invalid-source' });
    expect([pair.public.connections, pair.internal.connections]).toEqual([0, 0]);
  }, 60_000);

  it('judges the address a rewrite to another https host leads to', async () => {
    await userGitConfig(
      `[url "https://${INTERNAL}:${String(pair.port)}/"]\n\tinsteadOf = https://${NAME}:${String(pair.port)}/\n`,
    );
    await expect(clone([[PUBLIC_STAND_IN]])).rejects.toMatchObject({ code: 'invalid-source' });
    expect(pair.internal.connections).toBe(0);
  }, 60_000);
});
