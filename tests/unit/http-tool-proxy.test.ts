/**
 * `http.request` behind the editor's proxy. The released tool let the proxy
 * deliver the request and then refused the answer, because the peer was the
 * proxy: a write happened and the model was told it had failed. A proxied
 * request now works, after the same checks on this machine, and a direct one is
 * refused before a byte is written when it goes anywhere but the judged address.
 */
import http from 'node:http';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { redactText } from '../../src/core/redaction';
import { HttpRequestToolExecutor } from '../../src/infrastructure/http-request-tool-executor';
import { parseHostRules } from '../../src/sdk/http-host-rules';
import { createHttpTool } from '../../src/sdk/http-tool';
import { useEditorProxy, useSharedPool, type EditorProxySupport } from '../helpers/editor-proxy';

import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';
import type { HttpHostRule, HttpResolvedAddress } from '../../src/sdk/http-tool.types';

const servers: http.Server[] = [];
const pools: http.Agent[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  for (const pool of pools.splice(0)) pool.destroy();
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((done) => {
          server.closeAllConnections();
          server.close(() => {
            done();
          });
        }),
    ),
  );
});

interface Recorder {
  readonly port: number;
  /** One line per request that arrived: method, path, Host, body. */
  readonly seen: string[];
  readonly connections: () => string[];
}

async function recorder(name: string, redirectTo?: string): Promise<Recorder> {
  const seen: string[] = [];
  const connections: string[] = [];
  const server = http.createServer((request, response) => {
    let body = '';
    connections.push(String(request.headers.connection));
    request.on('data', (chunk: Buffer) => {
      body += chunk.toString();
    });
    request.on('end', () => {
      seen.push(
        `${String(request.method)} ${String(request.url)} ${String(request.headers.host)} ${body}`,
      );
      if (redirectTo === undefined) response.end(name);
      else response.writeHead(307, { location: redirectTo }).end();
    });
  });
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const address = server.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;
  return { port, seen, connections: () => connections };
}

/** Anything the proxy or the pool received would have arrived by now. */
const settle = (): Promise<void> => new Promise((done) => setTimeout(done, 100));

function rules(...hosts: string[]): readonly HttpHostRule[] {
  const parsed = parseHostRules(hosts);
  if (typeof parsed === 'string') throw new Error(parsed);
  return parsed;
}

const answers =
  (...addresses: string[]) =>
  (): Promise<readonly HttpResolvedAddress[]> =>
    Promise.resolve(addresses.map((address) => ({ address, family: 4 as const })));

const post = (url: string): Record<string, unknown> => ({ method: 'POST', url, body: 'k=v' });

describe('http.request behind the editor proxy', () => {
  it.each<EditorProxySupport>(['override', 'fallback'])(
    'works through the proxy (%s)',
    async (support) => {
      const proxy = await recorder('from the proxy');
      useEditorProxy({ support, route: `PROXY 127.0.0.1:${String(proxy.port)}`, dial: proxy.port });
      const tool = createHttpTool({
        rules: rules('api.example.com'),
        resolve: answers('93.184.216.34'),
      });
      const result = await tool.execute(post('http://api.example.com/orders'));
      expect(result).toMatchObject({ ok: true, status: 200, bodyText: 'from the proxy' });
      expect(proxy.seen).toEqual(['POST /orders api.example.com k=v']);
    },
  );

  it('works through the proxy from the editor tool itself', async () => {
    const proxy = await recorder('from the proxy');
    useEditorProxy({ support: 'override', route: 'PROXY proxy:3128', dial: proxy.port });
    const executor = new HttpRequestToolExecutor({
      httpAllowHosts: () => ['10.255.255.1'],
    } as never);
    const invocation = {
      toolName: 'http.request',
      operation: 'get',
      arguments: { method: 'GET', url: 'http://10.255.255.1/health' },
    } as unknown as ToolInvocation;
    await expect(executor.execute(invocation)).resolves.toMatchObject({
      structured: { ok: true, bodyText: 'from the proxy' },
    });
    expect(proxy.seen).toEqual(['GET /health 10.255.255.1 ']);
  });

  it.each([
    ['a host that is not allowed', 'http://other.example.com/', ['93.184.216.34']],
    ['a public name resolving inside', 'http://api.example.com/', ['93.184.216.34', '10.0.0.5']],
    ['a name resolving to cloud metadata', 'http://api.example.com/', ['169.254.169.254']],
    ['a name this machine cannot resolve', 'http://api.example.com/', []],
  ])('sends the proxy nothing for %s', async (_case, url, found) => {
    const proxy = await recorder('from the proxy');
    useEditorProxy({ support: 'override', route: 'PROXY proxy:3128', dial: proxy.port });
    const tool = createHttpTool({ rules: rules('api.example.com'), resolve: answers(...found) });
    await expect(tool.execute(post(url))).rejects.toThrow();
    await settle();
    expect(proxy.seen).toEqual([]);
  });

  it('judges a redirect on this machine before the proxy sees the next hop', async () => {
    const proxy = await recorder('unused', 'http://169.254.169.254/latest');
    useEditorProxy({ support: 'override', route: 'PROXY proxy:3128', dial: proxy.port });
    const tool = createHttpTool({
      rules: rules('api.example.com'),
      resolve: answers('93.184.216.34'),
    });
    const result = await tool.execute(post('http://api.example.com/a'));
    expect(result).toMatchObject({ ok: false, status: 307 });
    expect(JSON.stringify(result)).toContain('Redirect refused');
    await settle();
    expect(proxy.seen).toHaveLength(1);
  });

  it('stays direct and pinned under proxySupport "on", which skips a request with its own agent', async () => {
    const proxy = await recorder('from the proxy');
    const target = await recorder('from the target');
    useEditorProxy({ support: 'on', route: 'PROXY proxy:3128', dial: proxy.port });
    const tool = createHttpTool({
      rules: rules(`api.test:${String(target.port)}`),
      resolve: answers('127.0.0.1'),
    });
    const result = await tool.execute(post(`http://api.test:${String(target.port)}/direct`));
    expect(result).toMatchObject({ ok: true, bodyText: 'from the target' });
    expect(proxy.seen).toEqual([]);
  });

  it('does not tell the model the password in an unreachable proxy URL', async () => {
    const hidden = ['proxy', 'pass', 'phrase'].join('-');
    useEditorProxy({
      support: 'override',
      route: 'PROXY 127.0.0.1:1',
      dial: 1,
      failure: `Failed to establish a socket connection to proxies: PROXY someone:${hidden}@127.0.0.1:1`,
    });
    const tool = createHttpTool({
      rules: rules('api.example.com'),
      resolve: answers('93.184.216.34'),
    });
    const result = JSON.stringify(await tool.execute(post('http://api.example.com/')));
    expect(result).toContain('socket connection to proxies');
    expect(result).not.toContain(hidden);
    expect(result).not.toContain('someone');
  });

  it('hides the proxy list wherever that editor error is redacted, and nothing after the line', () => {
    const text = redactText(
      'Error: Failed to establish a socket connection to proxies: PROXY a:b c@p:1; DIRECT\nat connect',
    );
    expect(text).toBe(
      'Error: Failed to establish a socket connection to proxies: [REDACTED]\nat connect',
    );
  });
});

describe('http.request on a direct connection behind a replaced agent', () => {
  it('writes nothing when the connection ignored the pin', async () => {
    const stray = await recorder('stray');
    useEditorProxy({ support: 'override', route: 'DIRECT', dial: stray.port });
    const tool = createHttpTool({
      rules: rules('api.example.com'),
      resolve: answers('93.184.216.34'),
    });
    const result = await tool.execute(post('http://api.example.com/'));
    expect(result).toMatchObject({ ok: false, error: { code: 'CONNECTION_FAILED' } });
    expect(JSON.stringify(result)).toContain('approved address');
    await settle();
    expect(stray.seen).toEqual([]);
  });

  it('writes nothing on a pooled socket that leads to an address nobody judged', async () => {
    const other = await recorder('other');
    const pool = new http.Agent({ keepAlive: true });
    pools.push(pool);
    // Some other code in the same process leaves a connection to 127.0.0.1 in the pool.
    await new Promise<void>((done) => {
      http
        .request(
          {
            host: 'api.test',
            port: other.port,
            agent: pool,
            lookup: (_host, options, callback) => {
              if (options.all === true) callback(null, [{ address: '127.0.0.1', family: 4 }]);
              else callback(null, '127.0.0.1', 4);
            },
          },
          (response) => {
            response.resume();
            response.on('end', () => setImmediate(done));
          },
        )
        .end();
    });
    useSharedPool(pool);
    const tool = createHttpTool({
      rules: rules(`api.test:${String(other.port)}`),
      resolve: answers('127.0.0.2'),
    });
    const result = await tool.execute(post(`http://api.test:${String(other.port)}/write`));
    expect(result).toMatchObject({ ok: false });
    await settle();
    expect(other.seen).toEqual([`GET / api.test:${String(other.port)} `]);
  });

  it('asks to close its connection, so no other code inherits it', async () => {
    const target = await recorder('from the target');
    const pool = new http.Agent({ keepAlive: true });
    pools.push(pool);
    useSharedPool(pool);
    const tool = createHttpTool({
      rules: rules(`127.0.0.1:${String(target.port)}`),
    });
    await tool.execute({ method: 'GET', url: `http://127.0.0.1:${String(target.port)}/` });
    expect(target.connections()).toEqual(['close']);
  });
});
