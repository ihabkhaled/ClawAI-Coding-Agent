// --contract-checks: the scripted model asks for workspace.contract; the real tool checks a real local API.
import { createServer } from 'node:http';

import { check, runCli, setup, writeText } from './lib.mjs';

export const name = 'contract-checks';

const spec = {
  openapi: '3.0.3',
  info: { title: 'Items', version: '1' },
  paths: {
    '/health': {
      get: {
        responses: {
          200: {
            description: 'ok',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['ok'],
                  properties: { ok: { type: 'boolean' } },
                },
              },
            },
          },
        },
      },
    },
    '/items': {
      get: {
        responses: {
          200: {
            description: 'items',
            content: {
              'application/json': {
                schema: {
                  type: 'array',
                  items: {
                    type: 'object',
                    required: ['id', 'name'],
                    properties: { id: { type: 'integer' }, name: { type: 'string' } },
                  },
                },
              },
            },
          },
        },
      },
      post: { responses: { 201: { description: 'made' } } },
    },
    '/stats': {
      get: {
        responses: {
          200: {
            description: 'stats',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['total'],
                  properties: { total: { type: 'integer' } },
                },
              },
            },
          },
        },
      },
    },
  },
};

async function startApi() {
  const seen = [];
  const server = createServer((request, response) => {
    seen.push({ method: request.method, url: request.url });
    const send = (body) =>
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    if (request.url === '/health') return send({ ok: true });
    // Two deliberate breaks: a list item has a string id, and a top-level total is a string.
    if (request.url === '/items')
      return send([
        { id: '1', name: 'a' },
        { id: '2', name: 'b' },
      ]);
    if (request.url === '/stats') return send({ total: '2' });
    return response.writeHead(404).end('{}');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    seen,
    port: server.address().port,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(resolve);
      }),
  };
}

export async function run() {
  const api = await startApi();
  const url = `http://127.0.0.1:${String(api.port)}`;
  const world = await setup('contract', () => [
    { text: 'Checking the API. ' },
    {
      tool: {
        toolName: 'workspace.contract',
        operation: 'check',
        arguments: { path: 'openapi.json', url },
      },
    },
    { text: 'Done.' },
  ]);
  try {
    await writeText(`${world.dirs.workspace}/openapi.json`, JSON.stringify(spec));
    const result = await runCli({
      args: [
        '-p',
        'Check the API against openapi.json',
        '--contract-checks',
        '--http-allow-host',
        `127.0.0.1:${String(api.port)}`,
        '--allow-tools',
        'read,contract',
        '--workspace',
        world.dirs.workspace,
        '--output-format',
        'stream-json',
        '--no-stdin',
        '--model',
        'scripted-m',
        '--provider',
        'FAKE',
      ],
      cwd: world.dirs.workspace,
      env: world.env(),
    });
    check(result.code === 0, `exit ${String(result.code)}: ${result.stderr.slice(0, 300)}`);
    check(api.seen.length > 0, 'the API saw no request');
    check(
      api.seen.every((request) => ['GET', 'HEAD'].includes(request.method)),
      `a non GET/HEAD request arrived: ${JSON.stringify(api.seen)}`,
    );
    const sent = world.fake.runs[0].results.get('inv-2');
    check(sent?.status === 'succeeded', `contract tool did not run: ${JSON.stringify(sent)}`);
    const text = JSON.stringify(sent.structured);
    check(
      text.includes('/items') && text.includes('Item 0') && text.includes('id is string'),
      `the list break was not reported: ${text.slice(0, 500)}`,
    );
    check(
      text.includes('/stats') && text.includes('total is string'),
      `the object break was not reported: ${text.slice(0, 500)}`,
    );
    check(
      sent.structured.failed === 2 && sent.structured.passed === 1 && sent.structured.skipped === 1,
      `expected 2 failed, 1 passed and the POST skipped: ${text.slice(0, 300)}`,
    );
    check(
      result.events.some(
        (event) =>
          event.type === 'tool.result' && event.toolName === 'workspace.contract' && event.ok,
      ),
      'no ok tool.result for workspace.contract',
    );
    return `the real tool found both breaks (a string id inside the /items list, a string total in /stats) and passed /health; the API saw only ${[...new Set(api.seen.map((request) => request.method))].join('/')}; the POST was skipped`;
  } finally {
    await api.close();
    await world.close();
  }
}
