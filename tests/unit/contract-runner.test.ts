import { createServer } from 'node:http';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { runContract } from '../../src/sdk/contract-runner';
import { parseHostRules } from '../../src/sdk/http-host-rules';
import { createHttpTool } from '../../src/sdk/http-tool';

import type { ContractCollection, ContractOperation } from '../../src/sdk/contract-tool.types';
import type { HttpTool } from '../../src/sdk/http-tool.types';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

const seen: string[] = [];
let server: Server;
let base: string;
let http: HttpTool;
let arrived: () => void = () => undefined;

beforeAll(async () => {
  server = createServer((request, response) => {
    seen.push(`${request.method ?? ''} ${request.url ?? ''}`);
    // Never answers: what a cancelled request is waiting for.
    if (request.url === '/slow') {
      arrived();
      return;
    }
    if (request.url === '/moved') {
      response.writeHead(302, { location: '/ok' }).end();
      return;
    }
    if (request.url === '/list') {
      response.writeHead(200, { 'content-type': 'application/json' }).end('[{"id":"1"},{"id":2}]');
      return;
    }
    const status = request.url === '/missing' ? 404 : 200;
    response.writeHead(status, { 'content-type': 'application/json' }).end('{"id":1}');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  base = `http://127.0.0.1:${String(port)}`;
  const rules = parseHostRules([`127.0.0.1:${String(port)}`]);
  if (typeof rules === 'string') throw new Error(rules);
  http = createHttpTool({ rules });
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

function operation(target: string, extra: Partial<ContractOperation> = {}): ContractOperation {
  return {
    name: target,
    method: 'GET',
    target,
    headers: {},
    body: undefined,
    statuses: ['200'],
    contentTypes: ['application/json'],
    requiredKeys: ['id'],
    propertyTypes: [],
    bodyStatus: undefined,
    unresolved: undefined,
    ...extra,
  };
}

function collection(...operations: ContractOperation[]): ContractCollection {
  return { format: 'openapi', title: 't', baseUrl: undefined, operations, omitted: 0, unread: [] };
}

describe('contract runner', () => {
  it('is off unless switched on, and sends nothing', async () => {
    seen.length = 0;
    await expect(
      runContract(collection(operation('/ok')), { enabled: false, http, baseUrl: base }),
    ).rejects.toThrow('off');
    expect(seen).toEqual([]);
  });

  it('passes a response that matches, and reports the URL without its query', async () => {
    const report = await runContract(collection(operation('/ok?q=1')), {
      enabled: true,
      http,
      baseUrl: base,
    });
    expect(report).toMatchObject({ ok: true, passed: 1, failed: 0 });
    expect(report.results[0]?.url).toBe(`${base}/ok`);
  });

  it('reports a wrong status, content type and missing property, and follows no redirect', async () => {
    const report = await runContract(
      collection(
        operation('/missing'),
        operation('/ok', { contentTypes: ['text/csv'], requiredKeys: ['name'] }),
        operation('/moved'),
      ),
      { enabled: true, http, baseUrl: base },
    );
    expect(report.ok).toBe(false);
    expect(report.results[0]?.problems).toEqual(['Status 404, expected 200.']);
    expect(report.results[1]?.problems).toHaveLength(2);
    expect(report.results[2]?.status).toBe(302);
  });

  it('never sends a write without approval, and sends it when approved', async () => {
    seen.length = 0;
    const write = operation('/ok', { method: 'POST', body: '{"password":"not-a-real-value"}' });
    const options = { enabled: true, http, baseUrl: base };
    const unasked = await runContract(collection(write), options);
    const denied = await runContract(collection(write), {
      ...options,
      approve: () => Promise.resolve(false),
    });
    expect([unasked.skipped, denied.skipped, unasked.ok]).toEqual([1, 1, false]);
    expect(seen).toEqual([]);

    const previews: string[] = [];
    const approved = await runContract(collection(write), {
      ...options,
      approve: (request) => {
        previews.push(request.bodyPreview ?? '');
        return Promise.resolve(true);
      },
    });
    expect(approved.passed).toBe(1);
    expect(seen).toEqual(['POST /ok']);
    expect(previews[0]).not.toContain('not-a-real-value');
    expect(JSON.stringify(approved)).not.toContain('not-a-real-value');
  });

  it('refuses a host that is not allowed, and keeps a protocol-relative path on the base', async () => {
    seen.length = 0;
    const report = await runContract(
      collection(
        operation('http://169.254.169.254/latest'),
        operation('http://example.invalid/x'),
        operation('//example.invalid/y'),
      ),
      { enabled: true, http, baseUrl: base },
    );
    expect(report.results.map((result) => result.outcome)).toEqual([
      'refused',
      'refused',
      'passed',
    ]);
    expect(seen).toEqual(['GET /example.invalid/y']);
  });

  it('skips what has no usable URL or value', async () => {
    const report = await runContract(
      collection(operation('/a'), operation('/b/{x}', { unresolved: 'No value for x.' })),
      { enabled: true, http },
    );
    expect(report).toMatchObject({ ok: false, skipped: 2 });
  });

  it('stops at the request limit and at the time limit', async () => {
    const many = collection(operation('/ok'), operation('/ok'), operation('/ok'));
    const options = { enabled: true, http, baseUrl: base };
    const limited = await runContract(many, { ...options, maxRequests: 1 });
    expect(limited).toMatchObject({ passed: 1, notRun: 2 });
    let clock = 0;
    const timed = await runContract(many, {
      ...options,
      totalTimeoutMs: 1_000,
      now: () => (clock += 1_000),
    });
    expect(timed.notRun).toBe(3);
    expect(limited.ok).toBe(false);
  });

  it('is not ok when a path item was never read, and names it', async () => {
    const report = await runContract(
      { ...collection(operation('/ok')), unread: ['/external'] },
      { enabled: true, http, baseUrl: base },
    );
    expect(report).toMatchObject({ ok: false, passed: 1, notRun: 1, unread: ['/external'] });
  });

  it('is not ok when one operation was skipped, though the others passed', async () => {
    const report = await runContract(
      collection(operation('/ok'), operation('/ok', { method: 'POST' })),
      { enabled: true, http, baseUrl: base },
    );
    expect(report).toMatchObject({ ok: false, passed: 1, skipped: 1, cancelled: false });
  });

  it('reports a request cancelled in flight as cancelled, not failed, and the rest as not run', async () => {
    const controller = new AbortController();
    arrived = () => {
      controller.abort();
    };
    const report = await runContract(
      collection(operation('/ok'), operation('/slow'), operation('/ok')),
      { enabled: true, http, baseUrl: base, signal: controller.signal },
    );
    expect(report).toMatchObject({
      ok: false,
      cancelled: true,
      passed: 1,
      failed: 0,
      refused: 0,
      // The cancelled request itself and the one after it.
      notRun: 2,
    });
    expect(report.results[1]).toMatchObject({ outcome: 'cancelled', problems: ['Cancelled.'] });
  });

  it('reports a top-level property of the wrong type, naming the types and not the value', async () => {
    const propertyTypes = [
      { name: 'id', types: ['string', 'null'] },
      { name: 'absent', types: ['string'] },
    ];
    const options = { enabled: true, http, baseUrl: base };
    const wrong = await runContract(collection(operation('/ok', { propertyTypes })), options);
    expect(wrong).toMatchObject({ ok: false, failed: 1 });
    expect(wrong.results[0]?.problems).toEqual([
      'Wrong type: id is number, expected string or null.',
    ]);
    const right = [{ name: 'id', types: ['integer'] }];
    expect(
      await runContract(collection(operation('/ok', { propertyTypes: right })), options),
    ).toMatchObject({ ok: true, passed: 1 });
  });

  it('checks the items of a documented list, and names the item', async () => {
    const options = { enabled: true, http, baseUrl: base };
    const propertyTypes = [{ name: 'id', types: ['integer'] }];
    const list = operation('/list', { propertyTypes, bodyList: true });
    const wrong = await runContract(collection(list), options);
    expect(wrong).toMatchObject({ ok: false, failed: 1 });
    expect(wrong.results[0]?.problems).toEqual([
      'Item 0: Wrong type: id is string, expected integer.',
    ]);
    // A list the file documents as an object is not read item by item.
    const plain = operation('/list', { propertyTypes });
    expect(await runContract(collection(plain), options)).toMatchObject({ ok: true });
  });

  it('does not hold a response to the body documented for another status', async () => {
    const other = operation('/ok', {
      requiredKeys: ['name'],
      propertyTypes: [{ name: 'id', types: ['string'] }],
      bodyStatus: '201',
    });
    const options = { enabled: true, http, baseUrl: base };
    expect(await runContract(collection(other), options)).toMatchObject({ ok: true });
    expect(await runContract(collection({ ...other, bodyStatus: '2XX' }), options)).toMatchObject({
      failed: 1,
    });
  });

  it('sends nothing once cancelled, before the first request or during an approval', async () => {
    seen.length = 0;
    const before = await runContract(collection(operation('/ok')), {
      enabled: true,
      http,
      baseUrl: base,
      signal: AbortSignal.abort(),
    });
    expect(before).toMatchObject({ ok: false, cancelled: true, notRun: 1, results: [] });

    const controller = new AbortController();
    const during = await runContract(collection(operation('/ok', { method: 'POST' })), {
      enabled: true,
      http,
      baseUrl: base,
      signal: controller.signal,
      approve: () => {
        controller.abort();
        return Promise.resolve(true);
      },
    });
    expect(during).toMatchObject({ ok: false, cancelled: true, notRun: 1, results: [] });
    expect(seen).toEqual([]);
  });

  it.each(['?v=1', '#v1'])('refuses a base URL ending in %s and sends nothing', async (tail) => {
    seen.length = 0;
    await expect(
      runContract(collection(operation('/ok')), { enabled: true, http, baseUrl: `${base}${tail}` }),
    ).rejects.toThrow('query or fragment');
    expect(seen).toEqual([]);
  });

  it('bounds the expected statuses it repeats', async () => {
    const statuses = Array.from({ length: 5_000 }, (_, index) => String(1000 + index));
    const report = await runContract(collection(operation('/ok', { statuses })), {
      enabled: true,
      http,
      baseUrl: base,
    });
    expect(report.results[0]?.problems[0]?.length).toBeLessThan(300);
  });
});
