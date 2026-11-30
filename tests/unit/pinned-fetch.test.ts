import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import zlib from 'node:zlib';

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { pinnedLookup, resolvedAddresses } from '../../src/sdk/pinned-connection';
import { nodeEnvProxyCarries, pinnedFetch } from '../../src/sdk/pinned-fetch';
import { selfSignedPair, startTlsServer, type TestServer } from '../helpers/http-test-server';

const LOOPBACK = { addresses: ['127.0.0.1'] };

const servers: net.Server[] = [];
let received = '';

afterEach(async () => {
  vi.restoreAllMocks();
  received = '';
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((done) => {
          if (server instanceof http.Server) server.closeAllConnections();
          server.close(() => {
            done();
          });
        }),
    ),
  );
});

async function listen(server: net.Server): Promise<number> {
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const address = server.address();
  return typeof address === 'object' && address !== null ? address.port : 0;
}

const web = (handler: http.RequestListener): Promise<number> => listen(http.createServer(handler));

describe('pinnedFetch', () => {
  it('connects to the pinned address and keeps the name in the Host header', async () => {
    const port = await web((request, response) => {
      response.end(`${String(request.headers.host)} ${String(request.headers.connection)}`);
    });
    const response = await pinnedFetch(`http://nowhere.invalid:${String(port)}/`, {}, LOOPBACK);
    await expect(response.text()).resolves.toBe(`nowhere.invalid:${String(port)} close`);
  });

  it('sends a body, and reads a compressed answer with its status and headers', async () => {
    const port = await web((request, response) => {
      let body = '';
      request.on('data', (chunk: Buffer) => {
        body += chunk.toString();
      });
      request.on('end', () => {
        response.writeHead(201, { 'content-encoding': 'gzip', 'x-seen': String(request.method) });
        response.end(zlib.gzipSync(JSON.stringify({ body })));
      });
    });
    const response = await pinnedFetch(
      `http://nowhere.invalid:${String(port)}/`,
      { method: 'POST', body: 'a=1', headers: { 'Content-Type': 'text/plain' } },
      LOOPBACK,
    );
    expect([response.status, response.headers.get('x-seen')]).toEqual([201, 'POST']);
    await expect(response.json()).resolves.toEqual({ body: 'a=1' });
  });

  it('answers a bodyless status without a body', async () => {
    const port = await web((_request, response) => {
      response.writeHead(204).end();
    });
    const response = await pinnedFetch(`http://nowhere.invalid:${String(port)}/`, {}, LOOPBACK);
    expect([response.status, response.body]).toEqual([204, null]);
  });

  it.each<RequestInit['redirect']>(['error', 'follow', undefined])(
    'never follows a redirect (%s)',
    async (redirect) => {
      let requests = 0;
      const port = await web((_request, response) => {
        requests += 1;
        response.writeHead(302, { location: 'http://169.254.169.254/' }).end();
      });
      await expect(
        pinnedFetch(
          `http://nowhere.invalid:${String(port)}/`,
          redirect === undefined ? {} : { redirect },
          LOOPBACK,
        ),
      ).rejects.toThrow(/redirect/u);
      expect(requests).toBe(1);
    },
  );

  it('hands a redirect back when the caller judges each hop itself', async () => {
    const port = await web((_request, response) => {
      response.writeHead(302, { location: '/next' }).end();
    });
    const response = await pinnedFetch(
      `http://nowhere.invalid:${String(port)}/`,
      { redirect: 'manual' },
      LOOPBACK,
    );
    expect([response.status, response.headers.get('location')]).toEqual([302, '/next']);
  });

  it('opens nothing for a literal address that is not the pinned one', async () => {
    let connections = 0;
    const port = await web((_request, response) => response.end());
    servers.at(-1)?.on('connection', () => (connections += 1));
    await expect(
      pinnedFetch(`http://127.0.0.1:${String(port)}/`, {}, { addresses: ['203.0.113.7'] }),
    ).rejects.toThrow(/approved address/u);
    expect(connections).toBe(0);
  });

  it('opens nothing when nothing was approved', async () => {
    await expect(pinnedFetch('http://nowhere.invalid:9/', {}, { addresses: [] })).rejects.toThrow(
      /No approved address/u,
    );
  });

  it("rejects with the caller's reason when aborted, before and during a request", async () => {
    const port = await web(() => undefined);
    const url = `http://nowhere.invalid:${String(port)}/`;
    const before = AbortSignal.abort(new Error('stopped before'));
    await expect(pinnedFetch(url, { signal: before }, LOOPBACK)).rejects.toThrow('stopped before');
    const during = new AbortController();
    const pending = pinnedFetch(url, { signal: during.signal }, LOOPBACK);
    setTimeout(() => {
      during.abort(new Error('stopped during'));
    }, 20);
    await expect(pending).rejects.toThrow('stopped during');
  });

  it('does not read a cut connection as the end of the body', async () => {
    const port = await web((_request, response) => {
      response.writeHead(200, { 'content-length': '100' });
      response.write('half', () => response.socket?.destroy());
    });
    const response = await pinnedFetch(`http://nowhere.invalid:${String(port)}/`, {}, LOOPBACK);
    await expect(response.text()).rejects.toThrow();
  });

  it('closes the connection when the reader gives up', async () => {
    let closed: (() => void) | undefined;
    const done = new Promise<void>((resolve) => (closed = resolve));
    const port = await web((_request, response) => {
      response.writeHead(200);
      response.write('x'.repeat(1_000));
      response.once('close', () => closed?.());
    });
    const response = await pinnedFetch(`http://nowhere.invalid:${String(port)}/`, {}, LOOPBACK);
    await response.body?.cancel();
    await expect(done).resolves.toBeUndefined();
  });

  it('uses the platform fetch only when nothing was judged', async () => {
    const platform = vi.fn(() => Promise.resolve(new Response('platform')));
    vi.stubGlobal('fetch', platform);
    const response = await pinnedFetch('https://opted-out.invalid/', {});
    await expect(response.text()).resolves.toBe('platform');
    expect(platform).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });
});

/**
 * The editor replaces a request's agent. These stand in for what it does: a
 * proxy announces itself with a `proxy` event, a direct connection that does not
 * use the pinned lookup must be stopped before anything is written.
 */
function replaceAgent(route: string, dial: number): void {
  const real = http.request.bind(http);
  vi.spyOn(http, 'request').mockImplementation(((options: http.RequestOptions, callback) => {
    const agent = new http.Agent() as http.Agent & {
      addRequest: (request: http.ClientRequest, options: unknown) => void;
    };
    agent.createConnection = () => net.connect({ host: '127.0.0.1', port: dial });
    const add = agent.addRequest.bind(agent);
    // As the editor does it: the route is decided later, and announced before
    // the socket is handed to the request.
    agent.addRequest = (request, requestOptions) => {
      queueMicrotask(() => {
        request.emit('proxy', { proxy: route });
        add(request, requestOptions);
      });
    };
    return real({ ...options, agent }, callback as (r: http.IncomingMessage) => void);
  }) as typeof http.request);
}

describe('pinnedFetch behind a replaced agent', () => {
  const recorder = (): net.Server =>
    net.createServer((socket) => {
      socket.on('error', () => socket.destroy());
      socket.on('data', (data) => {
        received += data.toString();
        socket.end('HTTP/1.1 200 OK\r\ncontent-length: 2\r\nconnection: close\r\n\r\nok');
      });
    });

  it('lets a proxy carry the request, which resolves the name itself', async () => {
    const port = await listen(recorder());
    replaceAgent(`PROXY 127.0.0.1:${String(port)}`, port);
    // Nothing resolved here, as behind a company proxy with no local DNS.
    const response = await pinnedFetch('http://nowhere.invalid/', {}, { addresses: [] });
    await expect(response.text()).resolves.toBe('ok');
    expect(received).toContain('GET / HTTP/1.1');
  });

  it('writes nothing when a direct connection ignored the pin', async () => {
    const port = await listen(recorder());
    replaceAgent('DIRECT', port);
    await expect(
      pinnedFetch(
        'http://nowhere.invalid/',
        { method: 'POST', body: 'client_secret=abc' },
        { addresses: ['203.0.113.7'] },
      ),
    ).rejects.toThrow(/approved address/u);
    await new Promise<void>((done) => setTimeout(done, 100));
    expect(received).toBe('');
  });
});

describe('pinnedLookup', () => {
  const lookup = pinnedLookup(resolvedAddresses(['::1', 'not-an-address', '127.0.0.1']));
  const ask = (options: object): Promise<unknown> =>
    new Promise((resolve, reject) => {
      lookup('x.invalid', options, (error, address, family) => {
        if (error === null) resolve(family === undefined ? address : [address, family]);
        else reject(error);
      });
    });

  it('answers only with approved addresses, honouring the family asked for', async () => {
    await expect(ask({ all: true })).resolves.toEqual([
      { address: '::1', family: 6 },
      { address: '127.0.0.1', family: 4 },
    ]);
    await expect(ask({ family: 4 })).resolves.toEqual(['127.0.0.1', 4]);
    await expect(ask({})).resolves.toEqual(['::1', 6]);
  });
});

describe('TLS', () => {
  const pair = selfSignedPair();
  let server: TestServer | undefined;
  let trusted: https.AgentOptions['ca'];

  beforeAll(async () => {
    if (pair === undefined) return;
    server = await startTlsServer(pair);
    trusted = https.globalAgent.options.ca;
    https.globalAgent.options.ca = pair.cert;
  });
  afterAll(async () => {
    if (pair !== undefined) https.globalAgent.options.ca = trusted;
    await server?.close();
    pair?.dispose();
  });

  // The certificate names `localhost` and 127.0.0.1, the address dialled.
  it.skipIf(pair === undefined)('verifies the certificate against the host name', async () => {
    const port = String(server?.port ?? 0);
    const good = await pinnedFetch(`https://localhost:${port}/status/200`, {}, LOOPBACK);
    expect(good.status).toBe(200);
    await good.body?.cancel();
    await expect(
      pinnedFetch(`https://other.invalid:${port}/status/200`, {}, LOOPBACK),
    ).rejects.toMatchObject({ code: 'ERR_TLS_CERT_ALTNAME_INVALID' });
  });

  it.skipIf(pair === undefined)('refuses a certificate nobody trusts', async () => {
    https.globalAgent.options.ca = trusted;
    await expect(
      pinnedFetch(`https://localhost:${String(server?.port ?? 0)}/status/200`, {}, LOOPBACK),
    ).rejects.toMatchObject({ code: 'DEPTH_ZERO_SELF_SIGNED_CERT' });
  });
});

describe('plain Node told to use an environment proxy', () => {
  const runtime = (
    environment: Record<string, string>,
    supported = true,
    execArgv: string[] = [],
  ) => ({ environment, supported, execArgv }) as const;
  const url = new URL('https://api.example.com/x');
  const proxied = { NODE_USE_ENV_PROXY: '1', HTTPS_PROXY: 'http://proxy:3128' };

  it.each([
    ['the variable', runtime(proxied), true],
    ['the flag', runtime({ https_proxy: 'http://p:1' }, true, ['--use-env-proxy']), true],
    [
      'NODE_OPTIONS',
      runtime({ NODE_OPTIONS: '--no-warnings --use-env-proxy', https_proxy: 'http://p:1' }),
      true,
    ],
    ['a proxy variable alone, which Node ignores', runtime({ HTTPS_PROXY: 'http://p:1' }), false],
    ['a Node without the feature', runtime(proxied, false), false],
    ['no proxy for https', runtime({ NODE_USE_ENV_PROXY: '1', HTTP_PROXY: 'http://p:1' }), false],
    ['NO_PROXY naming the host', runtime({ ...proxied, NO_PROXY: 'api.example.com:443' }), false],
    ['NO_PROXY naming the domain', runtime({ ...proxied, NO_PROXY: 'a, *.example.com' }), false],
    ['NO_PROXY for everything', runtime({ ...proxied, no_proxy: '*' }), false],
    ['NO_PROXY for another host', runtime({ ...proxied, NO_PROXY: 'example.org' }), true],
  ])('is decided by %s', (_why, value, carried) => {
    expect(nodeEnvProxyCarries(url, value)).toBe(carried);
  });
});
