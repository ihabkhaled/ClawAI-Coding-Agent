import { createServer } from 'node:http';

import { answerFor, createFakeState } from './fake-backend';

import type { FakeBackend, FakeReply, FakeRequest } from './fake-backend';
import type { IncomingMessage, Server } from 'node:http';
import type { AddressInfo } from 'node:net';

const API = '/api/v1';

/** The stream of a plain chat question (not an agent run), which merge conflict help uses. */
function plainStream(request: FakeRequest, answer: string): FakeReply | undefined {
  if (!request.path.startsWith('/chat-messages/stream/')) return undefined;
  if (new URLSearchParams(request.search).get('protocol') === 'v2') return undefined;
  if (request.method !== 'GET') return { status: 200, body: {} };
  return {
    status: 200,
    stream: [
      `data: ${JSON.stringify({ type: 'content_delta', delta: answer })}\n\n`,
      `data: ${JSON.stringify({ type: 'done' })}\n\n`,
    ],
  };
}

async function readBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  const text = Buffer.concat(chunks).toString('utf8');
  if (text.length === 0) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

/** The fake backend, plus the plain chat stream the shared one does not serve. */
export async function startFeatureBackend(answer: string): Promise<FakeBackend> {
  const state = createFakeState(answer);
  const requests: FakeRequest[] = [];
  const server: Server = createServer((incoming, outgoing) => {
    void (async () => {
      const url = new URL(incoming.url ?? '/', 'http://fake');
      const logged: FakeRequest = {
        method: incoming.method ?? 'GET',
        path: url.pathname.startsWith(API) ? url.pathname.slice(API.length) : url.pathname,
        search: url.search,
        body: await readBody(incoming),
        ...(incoming.headers.authorization === undefined
          ? {}
          : { auth: incoming.headers.authorization }),
      };
      requests.push(logged);
      const reply = plainStream(logged, state.answer) ?? answerFor(logged, state);
      if ('stream' in reply) {
        outgoing.writeHead(200, { 'Content-Type': 'text/event-stream' });
        outgoing.end(reply.stream.join(''));
        return;
      }
      outgoing.writeHead(reply.status, { 'Content-Type': 'application/json' });
      outgoing.end(JSON.stringify(reply.body));
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const url = `http://127.0.0.1:${String(port)}`;
  return {
    url,
    apiUrl: `${url}${API}`,
    requests,
    state,
    setAnswer: (text) => {
      state.answer = text;
    },
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => {
          resolve();
        });
      }),
  };
}
