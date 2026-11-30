import http from 'node:http';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { startEgressProxy } from '../../src/sdk/browser-egress-proxy';
import { parseHostRules } from '../../src/sdk/http-host-rules';
import { createHttpTool } from '../../src/sdk/http-tool';

import type { BrowserEgressProxy } from '../../src/sdk/browser-egress.types';

/**
 * The attacks run the way an attacker would run them: through the real egress
 * proxy and the real HTTP sender, with nothing but this machine's loopback on the
 * wire. Names are answered by an injected resolver, and every target below must
 * be refused before a socket opens.
 */

let proxy: BrowserEgressProxy | undefined;
let server: http.Server | undefined;

afterEach(async () => {
  await proxy?.close();
  proxy = undefined;
  server?.closeAllConnections();
  server?.close();
  server = undefined;
});

const TARGETS: readonly string[] = [
  'http://169.254.169.254/latest/meta-data/',
  'http://[::ffff:a9fe:a9fe]/latest/meta-data/',
  'http://[64:ff9b::6464:64c8]/latest/meta-data/',
  'http://[2002:c000:c0::]/opc/v2/',
  'http://[fd00:ec2::23]/v1/credentials',
  'http://metadata.google.internal./computeMetadata/v1/',
  'http://rebound.example.com/',
];

const resolve = (): Promise<readonly string[]> => Promise.resolve(['64:ff9b:1::6464:64c8']);

function statusThroughProxy(address: string, target: string): Promise<number> {
  const { hostname, port } = new URL(address);
  return new Promise((done, failed) => {
    const request = http.request(
      { host: hostname, port: Number(port), path: target, agent: false },
      (response) => {
        response.resume();
        done(response.statusCode ?? 0);
      },
    );
    request.on('error', failed);
    request.end();
  });
}

describe('the real egress proxy', () => {
  it('answers 403 to every metadata spelling, even with each host listed', async () => {
    const onRefused = vi.fn();
    proxy = await startEgressProxy({
      allowHosts: TARGETS.map((target) => new URL(target).hostname),
      resolve,
      onRefused,
    });
    for (const target of TARGETS) {
      await expect(statusThroughProxy(proxy.server, target)).resolves.toBe(403);
    }
    expect(onRefused).toHaveBeenCalledTimes(TARGETS.length);
  });
});

describe('the real HTTP sender', () => {
  it('follows no redirect from a listed local server to a metadata endpoint', async () => {
    let location = '';
    server = http.createServer((_request, response) => {
      response.writeHead(302, { location }).end();
    });
    const listening = server;
    await new Promise<void>((done) => listening.listen(0, '127.0.0.1', done));
    const address = listening.address();
    const port = typeof address === 'object' && address !== null ? address.port : 0;
    const rules = parseHostRules([
      `127.0.0.1:${String(port)}`,
      ...TARGETS.map((target) => new URL(target).host.replace(/\.$/u, '')),
    ]);
    if (typeof rules === 'string') throw new Error(rules);
    const tool = createHttpTool({
      rules,
      resolve: () => Promise.resolve([{ address: '64:ff9b:1::6464:64c8', family: 6 }]),
    });
    for (const target of TARGETS) {
      location = target;
      await expect(
        tool.execute({ method: 'GET', url: `http://127.0.0.1:${String(port)}/` }),
      ).resolves.toMatchObject({ ok: false, error: expect.stringContaining('Redirect refused') });
    }
  });
});
