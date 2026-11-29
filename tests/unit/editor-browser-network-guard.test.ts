import http from 'node:http';
import net from 'node:net';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const launches: Record<string, unknown>[] = [];
const closed = vi.fn(() => Promise.resolve());
let failLaunch = false;

vi.mock('playwright-core', () => ({
  chromium: {
    launch: (options: Record<string, unknown>) => {
      launches.push(options);
      return failLaunch
        ? Promise.reject(new Error('no browser'))
        : Promise.resolve({ close: closed });
    },
  },
}));

import {
  allowedHostEntries,
  startEditorBrowserEgress,
} from '../../src/infrastructure/browser-session-egress';
import { PlaywrightBrowserDriver } from '../../src/infrastructure/playwright-browser-driver';
import { BrowserControllerService } from '../../src/services/browser-controller-service';

import type { BrowserOperation, BrowserScope } from '../../src/core/browser-operation';
import type { VscodeFileTransactionAdapter } from '../../src/infrastructure/vscode-file-transaction-adapter';

const scope = (allowedOrigins: string[] = []): BrowserScope => ({
  allowedOrigins,
  allowExternalNavigationWithApproval: true,
  allowDownloads: false,
  maxDownloadBytes: 1,
});

describe('which hosts the editor browser may reach inside the machine', () => {
  it('pins each allowed origin to its host and port', () => {
    expect(
      allowedHostEntries([
        'http://localhost:3000',
        'https://claw.local',
        'http://intranet',
        'http://[::1]:5173',
      ]),
    ).toEqual(['localhost:3000', 'claw.local:443', 'intranet:80', '::1:5173']);
  });
});

describe('the editor browser network guard', () => {
  let upstream: http.Server;
  let origin = '';

  beforeAll(async () => {
    upstream = http.createServer((_request, response) => {
      response.end('internal-body');
    });
    await new Promise<void>((done) => upstream.listen(0, '127.0.0.1', done));
    origin = `http://127.0.0.1:${String((upstream.address() as net.AddressInfo).port)}`;
  });
  afterAll(async () => {
    upstream.closeAllConnections();
    await new Promise<void>((done) =>
      upstream.close(() => {
        done();
      }),
    );
  });

  const get = (proxy: string, url: string): Promise<{ status: number; body: string }> =>
    new Promise((resolve, reject) => {
      const port = Number(new URL(proxy).port);
      http
        .get({ host: '127.0.0.1', port, path: url, agent: false }, (response) => {
          let body = '';
          response.on('data', (chunk: Buffer) => (body += chunk.toString()));
          response.on('end', () => {
            resolve({ status: response.statusCode ?? 0, body });
          });
        })
        .on('error', reject);
    });

  it('refuses a private address until it is allowed, and again when it is removed', async () => {
    const refused: string[] = [];
    const egress = await startEditorBrowserEgress({ onRefused: (reason) => refused.push(reason) });
    const proxy = egress.launchOptions.proxy.server;
    try {
      expect(await get(proxy, `${origin}/secret`)).toEqual({ status: 403, body: '' });
      expect(refused[0]).toContain('clawAI.browserOrigins');
      expect(refused[0]).not.toContain('--browser-allow-host');

      egress.allow([origin]);
      expect(await get(proxy, `${origin}/app`)).toEqual({ status: 200, body: 'internal-body' });

      egress.allow([]);
      expect(await get(proxy, `${origin}/app`)).toMatchObject({ status: 403 });
    } finally {
      await egress.close();
    }
  });

  it('never opens the cloud metadata address, even when it is listed', async () => {
    const refused: string[] = [];
    const egress = await startEditorBrowserEgress({ onRefused: (reason) => refused.push(reason) });
    try {
      egress.allow(['http://169.254.169.254']);
      const answer = await get(egress.launchOptions.proxy.server, 'http://169.254.169.254/latest');
      expect(answer.status).toBe(403);
      expect(refused[0]).toContain('no setting can open');
      expect(refused[0]).not.toContain('clawAI.browserOrigins');
    } finally {
      await egress.close();
    }
  });

  it('sends every browser connection through the guard, loopback included', async () => {
    const egress = await startEditorBrowserEgress({ onRefused: () => undefined });
    try {
      expect(egress.launchOptions.proxy.bypass).toBe('<-loopback>');
      expect(egress.launchOptions.args).toContain(
        '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
      );
    } finally {
      await egress.close();
    }
  });
});

describe('launching the editor browser', () => {
  const files = Object.create(null) as VscodeFileTransactionAdapter;
  const launch: BrowserOperation = {
    sessionId: 'session-12345',
    operation: 'launch',
    timeoutMs: 1_000,
    fullPage: false,
  };

  beforeEach(() => {
    launches.length = 0;
    failLaunch = false;
    closed.mockClear();
  });

  const listening = (server: string): Promise<boolean> =>
    new Promise((resolve) => {
      const socket = net.connect(Number(new URL(server).port), '127.0.0.1');
      socket.once('connect', () => {
        socket.destroy();
        resolve(true);
      });
      socket.once('error', () => {
        resolve(false);
      });
    });
  const proxyOf = (index: number): string =>
    (launches[index]?.proxy as { server: string } | undefined)?.server ?? '';

  it('is visible for the user, guarded, and stops its guard when closed', async () => {
    const driver = new PlaywrightBrowserDriver(files, process.cwd());

    await driver.execute(launch, scope());

    expect(launches[0]).toMatchObject({ headless: false, proxy: { bypass: '<-loopback>' } });
    expect(await listening(proxyOf(0))).toBe(true);
    await driver.disposeSession(launch.sessionId);
    expect(closed).toHaveBeenCalled();
    expect(await listening(proxyOf(0))).toBe(false);
  });

  it('leaves no guard behind when the browser cannot start', async () => {
    failLaunch = true;
    const driver = new PlaywrightBrowserDriver(files, process.cwd(), { headless: true });

    await expect(driver.execute(launch, scope())).rejects.toThrow('no browser');

    expect(launches[0]).toMatchObject({ headless: true });
    expect(await listening(proxyOf(0))).toBe(false);
  });
});

describe('what an approved navigation opens', () => {
  async function seenScopes(urls: readonly string[]): Promise<string[][]> {
    const seen: string[][] = [];
    const controller = new BrowserControllerService(
      {
        execute: (_operation, current) => {
          seen.push([...current.allowedOrigins]);
          return Promise.resolve({
            consoleFailures: [],
            networkFailures: [],
            accessibilityViolations: 0,
            structured: {},
          });
        },
        disposeSession: () => Promise.resolve(),
      },
      () => scope(['https://app.example.com']),
      { approveOrigin: () => Promise.resolve(true) },
    );
    for (const url of urls) {
      await controller.execute({
        sessionId: 'session-12345',
        operation: 'navigate',
        pageId: 'page:1',
        url,
      });
    }
    await controller.execute({
      sessionId: 'session-12345',
      operation: 'snapshot',
      pageId: 'page:1',
    });
    return seen;
  }

  it('keeps an approved local address reachable for that session', async () => {
    const seen = await seenScopes(['http://localhost:5173/page']);

    expect(seen.at(-1)).toEqual(['https://app.example.com', 'http://localhost:5173']);
  });

  it('does not list an approved public name, so it can never point inside later', async () => {
    const seen = await seenScopes(['https://docs.example.org/guide']);

    expect(seen.at(-1)).toEqual(['https://app.example.com']);
  });
});
