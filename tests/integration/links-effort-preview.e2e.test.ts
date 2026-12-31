import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { webText } from '../../src/core/web-text';
import { createAgent } from '../../src/sdk/create-agent';

import type { AgentConfig } from '../../src/sdk/create-agent.types';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

interface Seen {
  readonly path: string;
  readonly effort: string | undefined;
  readonly body: Record<string, unknown> | undefined;
}

const servers: Server[] = [];
const roots: string[] = [];

afterEach(async () => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
  for (const root of roots.splice(0)) rmSync(root, { force: true, recursive: true });
});

async function body(request: IncomingMessage): Promise<Record<string, unknown> | undefined> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return chunks.length === 0
    ? undefined
    : (JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>);
}

interface Fake {
  readonly write: boolean;
  answered: () => void;
}

const ANSWERS: Readonly<Record<string, unknown>> = {
  '/agent/runtime/protocol': {
    startFields: { clientIntent: true, outsideReading: true, readOnly: true },
  },
  '/chat-threads': { id: 'thread-e2e' },
  '/chat-messages/runtime/runs': { runId: 'run-1', generation: 'gen-1' },
};

const PREVIEWED: readonly unknown[] = [
  { type: 'model.preview', payload: { turnId: 't1', text: 'not final yet' } },
  { type: 'model.preview', payload: { turnId: 't1', text: '', hidden: true } },
  { type: 'model.delta', payload: { text: 'The answer.' } },
];

const WRITE_ASKED = {
  type: 'tool.requested',
  payload: {
    invocationId: 'invocation-1',
    toolName: 'workspace.file',
    operation: 'create',
    invocation: { arguments: { path: 'hello.txt', content: 'x' } },
  },
};

function frame(event: unknown): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}

async function stream(fake: Fake, response: ServerResponse): Promise<void> {
  response.writeHead(200, { 'Content-Type': 'text/event-stream' });
  if (fake.write) {
    const posted = new Promise<void>((resolve) => {
      fake.answered = resolve;
    });
    response.write(frame(WRITE_ASKED));
    await posted;
  } else {
    for (const event of PREVIEWED) response.write(frame(event));
  }
  response.end(frame({ type: 'run.completed' }));
}

/** A server that names the outside-reading start fields and streams a live answer preview. */
async function backend(write = false) {
  const seen: Seen[] = [];
  const fake: Fake = { write, answered: () => undefined };
  const server = createServer((request, response) => {
    void (async () => {
      const route = new URL(request.url ?? '/', 'http://fake').pathname.replace('/api/v1', '');
      const effort = request.headers['x-claw-effort'];
      seen.push({
        path: route,
        effort: typeof effort === 'string' ? effort : undefined,
        body: await body(request),
      });
      if (route.startsWith('/chat-messages/stream/')) {
        await stream(fake, response);
        return;
      }
      if (route.endsWith('/results')) fake.answered();
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify(ANSWERS[route] ?? {}));
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  servers.push(server);
  const url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}/api/v1`;
  return { url, seen };
}

async function run(config: Partial<AgentConfig>) {
  const server = await backend();
  const root = mkdtempSync(path.join(tmpdir(), 'claw-links-e2e-'));
  roots.push(root);
  webText.use(undefined);
  const events: unknown[] = [];
  const agent = createAgent({
    workspaceRoot: root,
    auth: { token: 'token' },
    backendUrl: server.url,
    permissionMode: 'plan',
    ...config,
  });
  const typed = 'summarise https://youtu.be/abc';
  const result = await agent.run(typed, {
    typedWords: typed,
    onEvent: (event) => events.push(event),
  });
  // The requests that start model work; the event stream only reads it.
  const chat = server.seen.filter(
    (one) => one.path.startsWith('/chat-messages') && !one.path.includes('/stream/'),
  );
  const start = server.seen.find((one) => one.path === '/chat-messages/runtime/runs');
  return { result, events, chat, start, root };
}

describe('a pasted link, the model effort and the live preview over a real socket', () => {
  it('asks the server to read the link and marks the conversation', async () => {
    const { result, start } = await run({});

    expect(result.text).toBe('The answer.');
    expect(start?.body).toMatchObject({
      outsideReading: true,
      readOnly: true,
      clientIntent: 'summarise https://youtu.be/abc',
    });
    expect(webText.holds('thread-e2e')).toBe(true);
  });

  it('asks before a later change to the same conversation, even where edits are accepted', async () => {
    await run({});
    const server = await backend(true);
    const root = mkdtempSync(path.join(tmpdir(), 'claw-links-e2e-'));
    roots.push(root);
    const asked: string[] = [];
    const agent = createAgent({
      workspaceRoot: root,
      auth: { token: 'token' },
      backendUrl: server.url,
      permissionMode: 'accept-edits',
      threadId: 'thread-e2e',
      permissions: {
        allow: ['read', 'write'],
        approve: (request) => {
          asked.push(request.operation);
          return Promise.resolve(false);
        },
      },
    });

    const result = await agent.run('now write the notes');

    expect(asked).toEqual(['create']);
    expect(existsSync(path.join(root, 'hello.txt'))).toBe(false);
    expect(result.outcome).toBe('blocked');
  });

  it('sends no effort until one is picked', async () => {
    const { chat } = await run({});

    expect(chat.length).toBeGreaterThan(0);
    expect(chat.map((one) => one.effort)).toEqual(chat.map(() => undefined));
  });

  it('sends the picked effort with every chat request', async () => {
    const { chat } = await run({ modelEffort: 'HIGH' });

    expect(chat.length).toBeGreaterThan(0);
    expect(chat.map((one) => one.effort)).toEqual(chat.map(() => 'HIGH'));
  });

  it('keeps the live preview out of the answer and out of the events a script reads', async () => {
    const { result, events } = await run({});

    expect(result.text).toBe('The answer.');
    expect(JSON.stringify(events)).not.toContain('not final yet');
    expect(JSON.stringify(events)).not.toContain('model.preview');
  });
});
