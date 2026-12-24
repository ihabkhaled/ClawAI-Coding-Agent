import assert from 'node:assert/strict';
import { createServer, connect } from 'node:net';
import { test } from 'node:test';

import { startFake } from '../../scripts/local-cli-proof/fake-clawai.mjs';
import { check, startTcpProxy } from '../../scripts/local-cli-proof/lib.mjs';

const { fetch } = globalThis;
const listen = (server) =>
  new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
const echo = () => createServer((socket) => socket.pipe(socket));

async function roundTrip(port) {
  return new Promise((resolve, reject) => {
    const socket = connect(port, '127.0.0.1');
    socket.once('error', reject);
    socket.once('data', (data) => {
      socket.destroy();
      resolve(data.toString());
    });
    socket.write('ping');
  });
}

test('check throws its message only when the condition is false', () => {
  assert.doesNotThrow(() => check(true, 'x'));
  assert.throws(() => check(false, 'broken'), /broken/u);
});

test('the proxy tunnels, is cut by stop() and works again on the same port after start()', async () => {
  const target = echo();
  const proxy = await startTcpProxy({ target: await listen(target) });
  const { port } = proxy;
  try {
    assert.equal(await roundTrip(port), 'ping');
    const open = connect(port, '127.0.0.1');
    await new Promise((resolve) => open.once('connect', resolve));
    const closed = new Promise((resolve) => open.once('close', resolve));
    await proxy.stop();
    await closed;
    await assert.rejects(roundTrip(port));
    await proxy.start();
    assert.equal(proxy.port, port);
    assert.equal(await roundTrip(port), 'ping');
  } finally {
    await proxy.stop();
    target.close();
  }
});

test('the fake server refuses a wrong token, serves a scripted run and meters usage', async () => {
  const fake = await startFake({
    script: () => [{ text: 'hi' }, { usage: { inputTokens: 3, outputTokens: 4 } }],
  });
  try {
    const call = (path, init = {}) =>
      fetch(fake.url + path, {
        ...init,
        headers: { Authorization: `Bearer ${fake.token}`, 'Content-Type': 'application/json' },
      });
    assert.equal((await fetch(`${fake.url}/auth/me/usage`)).status, 401);
    const thread = await (await call('/chat-threads', { method: 'POST', body: '{}' })).json();
    const start = await (
      await call('/chat-messages/runtime/runs', {
        method: 'POST',
        body: JSON.stringify({ threadId: thread.id, prompt: 'p', model: 'm' }),
      })
    ).json();
    assert.equal(start.runId, 'run-1');
    const text = await (await call(`/chat-messages/stream/${thread.id}?after=0`)).text();
    assert.match(text, /model\.delta/u);
    assert.match(text, /run\.completed/u);
    const usage = await (await call('/auth/me/usage')).json();
    assert.equal(usage.day.used, 7);
  } finally {
    await fake.close();
  }
});

test('a limited model gets a 429 with Retry-After', async () => {
  const fake = await startFake({ script: () => [], limited: (body) => body.model === 'slow' });
  try {
    const response = await fetch(`${fake.url}/chat-messages/runtime/runs`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${fake.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ threadId: 't', model: 'slow' }),
    });
    assert.equal(response.status, 429);
    assert.equal(response.headers.get('retry-after'), '1');
  } finally {
    await fake.close();
  }
});
