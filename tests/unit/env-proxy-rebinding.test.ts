/**
 * A pinned request under plain Node's environment proxy, in real processes of
 * the Node that runs the tests. Released code asked its own copy of the
 * `NO_PROXY` rules whether a proxy would carry the request and, if so, handed
 * it to the platform's `fetch` without the pin. Node has two sets of rules, and
 * both change between versions, so `fetch` often connected directly to whatever
 * the name resolved to by then.
 *
 * Three loopback servers say where a request really went: the approved address
 * (127.0.0.2), the one the name resolves to afterwards (127.0.0.1), and the
 * proxy. The second one must never receive anything.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { build } from 'esbuild';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { selfSignedPair } from '../helpers/http-test-server';

import type { ChildReport, ChildRequest } from '../helpers/env-proxy-child';

/** Node 22.21 and 24.5 on can send `node:http` through an environment proxy. */
const SUPPORTED = process.allowedNodeEnvironmentFlags.has('--use-env-proxy');
const pair = selfSignedPair('DNS:tls.test');
const windows = process.platform === 'win32';

const seen = { approved: [] as string[], rebound: [] as string[], proxy: [] as string[] };
const credentials: (string | undefined)[] = [];
const servers: net.Server[] = [];
/** A tunnel's socket leaves the http server, which then cannot close it. */
const tunnels: net.Socket[] = [];
let directory = '';
let port = 0;
let proxyPort = 0;
let tlsPort = 0;
/** Tunnels the proxy was asked for and never answered, by whether they were closed. */
const stalled: { closed: boolean }[] = [];

function listen(server: net.Server, listenPort: number, host: string): Promise<number> {
  servers.push(server);
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(listenPort, host, () => {
      const address = server.address();
      resolve(typeof address === 'object' && address !== null ? address.port : 0);
    });
  });
}

const origin = (log: string[], body: string): http.Server =>
  http.createServer((request, response) => {
    log.push(String(request.url));
    response.end(body);
  });

/** A forward proxy: absolute-form requests, and tunnels to the TLS server or answered by itself. */
function forwardProxy(): http.Server {
  const proxy = http.createServer((request, response) => {
    seen.proxy.push(`${String(request.url)} host=${String(request.headers.host)}`);
    credentials.push(request.headers['proxy-authorization']);
    response.end('PROXY');
  });
  proxy.on('connect', (request, socket: net.Socket) => {
    const authority = String(request.url);
    credentials.push(request.headers['proxy-authorization']);
    tunnels.push(socket);
    socket.on('error', () => socket.destroy());
    if (authority.startsWith('refused.test:')) {
      socket.end('HTTP/1.1 403 Forbidden\r\ncontent-length: 0\r\n\r\n');
    } else if (authority.startsWith('stalled.test:')) {
      const tunnel = { closed: false };
      stalled.push(tunnel);
      socket.on('close', () => (tunnel.closed = true));
      socket.on('end', () => socket.end());
      socket.resume();
    } else if (authority.endsWith(`:${String(tlsPort)}`)) {
      seen.proxy.push(`CONNECT ${authority}`);
      const upstream = net.connect(tlsPort, '127.0.0.1', () => {
        socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        socket.pipe(upstream).pipe(socket);
      });
      upstream.on('error', () => socket.destroy());
    } else {
      // A tunnel for plain http, as the platform's `fetch` opens one.
      socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      socket.once('data', (data) => {
        seen.proxy.push(data.toString().split('\r\n')[0] ?? '');
        socket.end('HTTP/1.1 200 OK\r\ncontent-length: 5\r\nconnection: close\r\n\r\nPROXY');
      });
    }
  });
  return proxy;
}

beforeAll(async () => {
  directory = mkdtempSync(path.join(tmpdir(), 'env-proxy-'));
  await build({
    entryPoints: [path.resolve('tests/helpers/env-proxy-child.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: path.join(directory, 'child.cjs'),
    logLevel: 'silent',
  });
  port = await listen(origin(seen.rebound, 'REBOUND'), 0, '127.0.0.1');
  await listen(origin(seen.approved, 'APPROVED'), port, '127.0.0.2');
  proxyPort = await listen(forwardProxy(), 0, '127.0.0.1');
  if (pair !== undefined) {
    writeFileSync(path.join(directory, 'ca.pem'), pair.cert);
    const secure = https.createServer({ key: pair.key, cert: pair.cert }, (request, response) => {
      seen.rebound.push(`tls ${String(request.url)} host=${String(request.headers.host)}`);
      response.end('TLS');
    });
    tlsPort = await listen(secure, 0, '127.0.0.1');
  }
}, 60_000);

afterAll(async () => {
  for (const socket of tunnels.splice(0)) socket.destroy();
  await Promise.all(
    servers.map(
      (server) =>
        new Promise<void>((done) => {
          if (server instanceof http.Server || server instanceof https.Server) {
            server.closeAllConnections();
          }
          server.close(() => {
            done();
          });
        }),
    ),
  );
  pair?.dispose();
  rmSync(directory, { recursive: true, force: true });
});

/** This process's environment with every proxy and Node option removed, then `extra`. */
function childEnvironment(extra: Readonly<Record<string, string>>): NodeJS.ProcessEnv {
  const kept = Object.entries(process.env).filter(([name]) => !/proxy|^node_options$/iu.test(name));
  return { ...Object.fromEntries(kept), ...extra };
}

function request(
  input: ChildRequest,
  environment: Readonly<Record<string, string>>,
): Promise<ChildReport> {
  return new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      ['--no-warnings', path.join(directory, 'child.cjs'), JSON.stringify(input)],
      { env: childEnvironment(environment), timeout: 15_000 },
    );
    let out = '';
    let errors = '';
    child.stdout.on('data', (chunk: Buffer) => (out += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (errors += chunk.toString()));
    child.on('close', (code) => {
      resolve(
        out === ''
          ? { error: `child ended ${String(code)}: ${errors.slice(0, 600)}` }
          : (JSON.parse(out) as ChildReport),
      );
    });
  });
}

const proxyUrl = (host = '127.0.0.1', auth = ''): string =>
  `http://${auth}${host}:${String(proxyPort)}`;

const on = (extra: Readonly<Record<string, string>> = {}): Record<string, string> => ({
  NODE_USE_ENV_PROXY: '1',
  HTTP_PROXY: proxyUrl(),
  HTTPS_PROXY: proxyUrl(),
  ...extra,
});

const arrived = (log: readonly string[], marker: string): boolean =>
  log.some((line) => line.includes(marker));

/** Where the request for `marker` went, from the three servers' point of view. */
async function route(
  marker: string,
  environment: Readonly<Record<string, string>>,
  url = `http://rebind.test:${String(port)}/${marker}`,
): Promise<{ readonly went: readonly string[]; readonly report: ChildReport }> {
  const report = await request({ url, addresses: ['127.0.0.2'] }, environment);
  // One case's marker may begin another's: `-a-wildcard`, `-a-wildcard-on-…`.
  const whole = new RegExp(`/${marker}(?![\\w-])`, 'u');
  const went = (['approved', 'rebound', 'proxy'] as const).filter((name) =>
    seen[name].some((line) => whole.test(line)),
  );
  return { went, report };
}

describe.concurrent('a pinned request under an environment proxy', () => {
  // `direct` means pinned: some reader of the list, in some Node, bypasses the
  // proxy for it. `proxy` means no reader does. Without proxy support in this
  // Node every request is direct.
  it.each([
    ['unset', undefined, 'proxy'],
    ['empty', '', 'proxy'],
    ['the name', 'rebind.test', 'direct'],
    ['a parent name', 'test', 'direct'],
    ['a parent with a leading dot', '.test', 'direct'],
    ['the name with a leading dot', '.rebind.test', 'direct'],
    ['a wildcard', '*.test', 'direct'],
    [
      'a wildcard on the name itself, which only some Node versions apply',
      '*.rebind.test',
      'direct',
    ],
    ['a lone star', '*', 'direct'],
    ['a star in a list', 'a.example,*', 'direct'],
    ['a list split by spaces', 'a.example rebind.test', 'direct'],
    ['a list split by tabs', 'a.example\trebind.test', 'direct'],
    ['spaces around an entry', ' rebind.test ', 'direct'],
    ['upper case', 'REBIND.TEST', 'direct'],
    ['the name with its port', 'rebind.test:PORT', 'direct'],
    ['a parent with the port', '.test:PORT', 'direct'],
    ['the name with another port', 'rebind.test:1', 'proxy'],
    ['a trailing dot', 'rebind.test.', 'direct'],
    ['part of a label', 'bind.test', 'proxy'],
    ['a CIDR block, which no Node reads', '127.0.0.0/8', 'proxy'],
    ['a list split by semicolons, which no Node reads', 'a;rebind.test', 'proxy'],
  ] as const)('NO_PROXY: %s', async (label, spelling, expected) => {
    const marker = `no-proxy-${label.replace(/\W+/gu, '-')}`;
    const noProxy =
      spelling === undefined ? {} : { NO_PROXY: spelling.replace('PORT', String(port)) };
    const { went, report } = await route(marker, on(noProxy));
    const direct = !SUPPORTED || expected === 'direct';
    expect(went).toEqual([direct ? 'approved' : 'proxy']);
    expect(report).toMatchObject({ status: 200, body: direct ? 'APPROVED' : 'PROXY' });
  });

  it.runIf(SUPPORTED)('stays direct when the runtime has the proxy switched off', async () => {
    const { went } = await route('opted-out', on({ NODE_OPTIONS: '--no-use-env-proxy' }));
    expect(went).toEqual(['approved']);
  });

  it('stays direct when nothing turns the proxy on', async () => {
    const { went } = await route('not-on', { HTTP_PROXY: proxyUrl() });
    expect(went).toEqual(['approved']);
  });

  // Windows has one variable for both spellings.
  it.skipIf(windows).each([
    ['no_proxy is empty and NO_PROXY is not', { no_proxy: '', NO_PROXY: '*' }],
    ['the two NO_PROXY spellings disagree', { no_proxy: 'a.example', NO_PROXY: 'rebind.test' }],
    ['http_proxy is empty and HTTP_PROXY is not', { http_proxy: '' }],
  ])('stays direct when %s', async (label, environment) => {
    const { went } = await route(`unsure-${label.replace(/\W+/gu, '-')}`, on(environment));
    expect(went).toEqual(['approved']);
  });

  it('never sends a loopback name to the proxy', async () => {
    const { went } = await route('loopback', on(), `http://localhost:${String(port)}/loopback`);
    expect(went).toEqual(['approved']);
  });

  it.runIf(SUPPORTED)('resolves a proxy named by host normally, not with the pin', async () => {
    const report = await request(
      { url: `http://nowhere.invalid:${String(port)}/by-name`, addresses: [] },
      on({ HTTP_PROXY: proxyUrl('localhost') }),
    );
    expect(report).toMatchObject({ status: 200, body: 'PROXY' });
    expect(arrived(seen.proxy, '/by-name')).toBe(true);
  });

  it.runIf(SUPPORTED)('signs in to the proxy with the credentials in its URL', async () => {
    const hidden = ['pass', 'phrase'].join('@');
    const environment = on({
      HTTP_PROXY: proxyUrl('127.0.0.1', `someone:${encodeURIComponent(hidden)}@`),
    });
    const { went } = await route('signed-in', environment);
    expect(went).toEqual(['proxy']);
    expect(credentials).toContain(`Basic ${Buffer.from(`someone:${hidden}`).toString('base64')}`);
  });

  it.runIf(SUPPORTED && pair !== undefined)(
    'tunnels https and checks the certificate against the host name',
    async () => {
      const environment = on({ NODE_EXTRA_CA_CERTS: path.join(directory, 'ca.pem') });
      const url = (host: string): string => `https://${host}:${String(tlsPort)}/over-tls`;
      const good = await request({ url: url('tls.test'), addresses: ['127.0.0.2'] }, environment);
      expect(good).toMatchObject({ status: 200, body: 'TLS' });
      expect(arrived(seen.proxy, `CONNECT tls.test:${String(tlsPort)}`)).toBe(true);
      const before = seen.rebound.length;
      const wrong = await request({ url: url('other.test'), addresses: [] }, environment);
      expect(wrong.error).toContain('ERR_TLS_CERT_ALTNAME_INVALID');
      expect(seen.rebound.slice(before).filter((line) => line.startsWith('tls '))).toEqual([]);
    },
  );

  // Node 22.21.0 and 24.5.0 put the proxy URL, password included, into this error.
  it.runIf(SUPPORTED).each([
    ['encoded', 'someone:pass-phrase@'],
    ['with a bare @ in the password', 'someone:pass@phrase@'],
  ])('reports a refused tunnel without the proxy URL (%s)', async (_case, auth) => {
    const report = await request(
      { url: 'https://refused.test:443/', addresses: [] },
      on({ HTTPS_PROXY: proxyUrl('127.0.0.1', auth) }),
    );
    expect(report.error).toBe('ERR_PROXY_TUNNEL The proxy did not open a tunnel (HTTP 403)');
  });

  it.runIf(SUPPORTED)('stops on abort while the proxy never answers the tunnel', async () => {
    const started = Date.now();
    const report = await request(
      { url: 'https://stalled.test:443/', addresses: [], abortAfterMs: 400 },
      on(),
    );
    expect(report.error).toMatch(/abort|timeout/iu);
    expect(Date.now() - started).toBeLessThan(10_000);
    expect(stalled.length).toBeGreaterThan(0);
  });

  it.runIf(SUPPORTED)('leaves nothing on a signal that outlives its requests', async () => {
    const report = await request(
      { url: `http://rebind.test:${String(port)}/one-signal`, addresses: [], onOneSignal: 5 },
      on(),
    );
    expect(report).toEqual({ listenersLeft: 0 });
  });

  it.each([
    ['a SOCKS proxy', 'socks5://127.0.0.1:PROXY'],
    ['no scheme', '127.0.0.1:PROXY'],
  ])('stays direct for a proxy setting Node cannot use: %s', async (label, value) => {
    const setting = value.replace('PROXY', String(proxyPort));
    const { went, report } = await route(
      `unusable-${label.replace(/\W+/gu, '-')}`,
      on({ HTTP_PROXY: setting }),
    );
    // Some Node versions refuse to start with such a value; then nothing is sent.
    if (report.error?.startsWith('child ended') === true) expect(went).toEqual([]);
    else expect(went).toEqual(['approved']);
  });
});
