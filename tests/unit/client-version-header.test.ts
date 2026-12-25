import { readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { version } from '../../package.json';
import { BackendClient } from '../../src/backend/backend-client';
import { fetchLease } from '../../src/backend/backend-fetch';
import { clawFetch, localizeRedirectMessage } from '../../src/core/client-version';
import { REDIRECT_MESSAGE } from '../../src/core/client-version.constants';
import { HeadlessTransport } from '../../src/headless/headless-transport';
import { httpMediaCreation } from '../../src/sdk/media-creation-http';
import { httpVision } from '../../src/sdk/vision-port-http';

import type { AddressInfo } from 'node:net';

const HEADER = 'x-claw-client-version';

function recorder() {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fetcher = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return new Response('[]', { status: 200 });
  });
  return { calls, fetcher: fetcher as unknown as typeof fetch };
}

function expectVersioned(calls: ReturnType<typeof recorder>['calls']): void {
  expect(calls.length).toBeGreaterThan(0);
  for (const { init } of calls) {
    expect((init?.headers as Record<string, string>)[HEADER]).toBe(version);
    expect(init?.redirect).toBe('error');
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a ClawAI address that redirects', () => {
  it('says so instead of calling the server unavailable', async () => {
    const server = createServer((_request, response) => {
      response.writeHead(301, { location: 'https://elsewhere.invalid/' });
      response.end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const url = `http://127.0.0.1:${String(port)}/`;

    await expect(clawFetch()(url)).rejects.toThrow(/redirects/u);
    await expect(
      fetchLease(clawFetch(), url, { method: 'GET', headers: {}, timeoutMs: 5_000 }),
    ).rejects.toThrow(/redirects/u);
    server.close();
  });
});

describe('the redirect words', () => {
  it('are the ones the editor passed in its own language', async () => {
    localizeRedirectMessage('Der Server leitet weiter.');
    const fetcher = vi.fn(async () => {
      throw new TypeError('fetch failed', { cause: new Error('unexpected redirect') });
    });

    await expect(clawFetch(fetcher as never)('https://claw.local')).rejects.toThrow(
      'Der Server leitet weiter.',
    );
    localizeRedirectMessage(REDIRECT_MESSAGE);
  });
});

describe('every request to ClawAI names the client version', () => {
  it('from the backend client', async () => {
    const { calls, fetcher } = recorder();
    const client = new BackendClient({
      backendUrl: 'https://claw.local',
      fetcher,
      sessionVault: { loadBound: async () => null } as never,
      timeoutMs: 1_000,
    });

    await client.getProfileWithAccessToken('token').catch(() => undefined);

    expectVersioned(calls);
  });

  it('from the command line transport', async () => {
    const { calls, fetcher } = recorder();
    vi.stubGlobal('fetch', fetcher);
    const transport = new HeadlessTransport('https://claw.local/api/v1');

    await transport.accountRead('token', '/connectors/available-models');
    await transport.heartbeat('token', new AbortController().signal);

    expectVersioned(calls);
  });

  it('from the SDK media and vision clients', async () => {
    const { calls, fetcher } = recorder();
    const token = (): string => 'token';

    await httpMediaCreation('https://claw.local/api/v1', token, fetcher).models();
    await httpVision('https://claw.local/api/v1', token, fetcher).models();

    expectVersioned(calls);
  });

  it('through no plain fetch: each file that talks to ClawAI uses the versioned one', () => {
    const root = path.resolve(__dirname, '../../src');
    const bare = /(?:\?\?|=)\s*fetch\b|await fetch\(/u;
    const offenders = ['backend', 'headless', 'sdk'].flatMap((folder) =>
      readdirSync(path.join(root, folder), { recursive: true, encoding: 'utf8' })
        .filter(
          (file) => file.endsWith('.ts') && !file.startsWith('mcp') && !/pinned|tool/u.test(file),
        )
        .filter((file) => bare.test(readFileSync(path.join(root, folder, file), 'utf8')))
        .map((file) => `${folder}/${file}`),
    );

    expect(offenders).toEqual([]);
  });
});
