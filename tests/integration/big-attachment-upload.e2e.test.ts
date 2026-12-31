import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { BackendClient } from '../../src/backend/backend-client';
import { MAX_ATTACHMENT_BYTES, chatAttachmentsSchema } from '../../src/core/chat-attachment';
import { SessionVault, type SecretStoragePort } from '../../src/core/session-vault';
import { AttachmentUploadService } from '../../src/services/attachment-upload-service';

import type { ChatAttachment } from '../../src/core/chat-attachment';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

/** Faults to inject on the piece at this index, once each, in order. */
type Fault = 'error500' | 'drop' | 'expired' | 'tooLarge';

interface Session {
  readonly declared: number;
  readonly total: number;
  readonly pieces: Map<number, Buffer>;
}

const servers: Server[] = [];

afterEach(async () => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

async function body(request: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return chunks.length === 0
    ? {}
    : (JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>);
}

function send(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(value));
}

interface Store {
  readonly sessions: Map<string, Session>;
  readonly stored: Map<string, Buffer>;
  readonly faults: Record<number, Fault[]>;
}

const FAULT_STATUS = { error500: 500, tooLarge: 413, expired: 401 } as const;

const TOKENS = {
  accessToken: 'second',
  refreshToken: 'refresh-2',
  expiresIn: 900,
  refreshExpiresIn: 2_592_000,
  tokenType: 'Bearer',
};

function open(store: Store, sent: Record<string, unknown>, response: ServerResponse): void {
  const id = `up-${randomUUID()}`;
  const declared = Number(sent.sizeBytes);
  store.sessions.set(id, { declared, total: Number(sent.totalChunks), pieces: new Map() });
  send(response, 201, { uploadId: id });
}

function takePiece(
  store: Store,
  [id, index]: readonly [string, number],
  sent: Record<string, unknown>,
  request: IncomingMessage,
  response: ServerResponse,
): void {
  const fault = store.faults[index]?.shift();
  if (fault === 'drop') {
    request.socket.destroy();
    return;
  }
  const session = store.sessions.get(id);
  if (fault !== undefined || session === undefined) {
    send(response, fault === undefined ? 404 : FAULT_STATUS[fault], { message: 'refused' });
    return;
  }
  session.pieces.set(index, Buffer.from(String(sent.content), 'base64'));
  const staged = [...session.pieces.values()].reduce((sum, part) => sum + part.length, 0);
  send(response, staged > session.declared ? 413 : 201, {});
}

function complete(store: Store, id: string, response: ServerResponse): void {
  const session = store.sessions.get(id);
  const parts = [...(session?.pieces.entries() ?? [])].sort(([left], [right]) => left - right);
  const whole = Buffer.concat(parts.map(([, part]) => part));
  if (session?.pieces.size !== session?.total || whole.length !== session?.declared) {
    send(response, 409, { message: 'incomplete' });
    return;
  }
  store.stored.set(`file-${id}`, whole);
  store.sessions.delete(id);
  send(response, 201, { id: `file-${id}`, filename: 'big.bin', sizeBytes: whole.length });
}

function single(store: Store, sent: Record<string, unknown>, response: ServerResponse): void {
  const id = `file-${randomUUID()}`;
  store.stored.set(id, Buffer.from(String(sent.content), 'base64'));
  send(response, 201, { id });
}

function route(
  store: Store,
  request: IncomingMessage,
  path: string,
  sent: Record<string, unknown>,
  response: ServerResponse,
): void {
  const last = path.split('/').at(-1) ?? '';
  const piece = /^\/files\/upload\/chunked\/([^/]+)\/chunks\/(\d+)$/u.exec(path);
  const done = /^\/files\/upload\/chunked\/([^/]+)\/complete$/u.exec(path);
  if (request.method === 'DELETE') {
    store.sessions.delete(last);
    store.stored.delete(last);
    send(response, 200, { aborted: true });
  } else if (path === '/auth/refresh') send(response, 200, TOKENS);
  else if (path === '/files/upload') single(store, sent, response);
  else if (path === '/files/upload/chunked/init') open(store, sent, response);
  else if (done !== null) complete(store, done[1] ?? '', response);
  else if (piece !== null)
    takePiece(store, [piece[1] ?? '', Number(piece[2])], sent, request, response);
  else send(response, 404, {});
}

/** A files service with the real service's rules for a chunked upload. */
async function fileServer(
  faults: Record<number, Fault[]> = {},
  onRequest: (path: string) => void = () => undefined,
) {
  const store: Store = { sessions: new Map(), stored: new Map(), faults };
  const log: string[] = [];
  const server = createServer((request, response) => {
    void (async () => {
      const path = new URL(request.url ?? '/', 'http://fake').pathname.replace('/api/v1', '');
      log.push(`${request.method ?? ''} ${path}`);
      // A stopped client drops a piece half sent, and there is then nothing to answer.
      const sent = await body(request).catch(() => undefined);
      if (sent === undefined) return;
      onRequest(path);
      // The server finishes what it was asked even when the answer is no longer wanted.
      await new Promise((resolve) => setTimeout(resolve, 5));
      route(store, request, path, sent, response);
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  servers.push(server);
  const url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  return { url, stored: store.stored, sessions: store.sessions, log };
}

class MemorySecrets implements SecretStoragePort {
  private readonly values = new Map<string, string>();
  get(key: string): Thenable<string | undefined> {
    return Promise.resolve(this.values.get(key));
  }
  store(key: string, value: string): Thenable<void> {
    this.values.set(key, value);
    return Promise.resolve();
  }
  delete(key: string): Thenable<void> {
    this.values.delete(key);
    return Promise.resolve();
  }
}

async function client(url: string): Promise<BackendClient> {
  const vault = new SessionVault(new MemorySecrets());
  await vault.save(url, {
    accessToken: 'first',
    refreshToken: 'refresh',
    expiresIn: 900,
    refreshExpiresIn: 2_592_000,
    tokenType: 'Bearer',
  });
  return new BackendClient({ backendUrl: url, sessionVault: vault, timeoutMs: 30_000 });
}

function attachment(bytes: Buffer, name = 'big.txt'): ChatAttachment {
  return {
    clientId: `id-${name}`,
    content: bytes.toString('base64'),
    filename: name,
    mimeType: 'text/plain',
    sizeBytes: bytes.length,
  };
}

const sha = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

describe('a large attachment over a real socket', () => {
  it('arrives byte for byte at the 50 MiB limit, through a broken piece, a dropped connection and an expired token', async () => {
    const server = await fileServer({ 2: ['error500'], 5: ['drop'], 9: ['expired'] });
    const bytes = randomBytes(MAX_ATTACHMENT_BYTES);
    const [prepared] = chatAttachmentsSchema.parse([attachment(bytes)]);

    const uploaded = await (
      await client(server.url)
    ).uploadFile(prepared ?? attachment(Buffer.alloc(0)));

    expect(sha(server.stored.get(uploaded.id) ?? Buffer.alloc(0))).toBe(sha(bytes));
    expect(server.log.filter((line) => line.endsWith('/chunked/init'))).toHaveLength(1);
    expect(server.log.filter((line) => line.startsWith('DELETE'))).toEqual([]);
  }, 60_000);

  it('gives up at once on a refusal the server will repeat, and hands the session back', async () => {
    const server = await fileServer({ 1: ['tooLarge'] });

    await expect(
      (await client(server.url)).uploadFile(attachment(randomBytes(9 * 1024 * 1024))),
    ).rejects.toThrow();

    expect(server.log.filter((line) => line.endsWith('/chunks/1'))).toHaveLength(1);
    expect(server.sessions.size).toBe(0);
    expect(server.stored.size).toBe(0);
  });

  it('removes the files already uploaded and the open session when the person stops', async () => {
    const server = await fileServer();
    const backend = await client(server.url);
    const stop = new AbortController();
    const service = new AttachmentUploadService(() => backend);

    await expect(
      service.upload(
        [
          attachment(randomBytes(5 * 1024 * 1024), 'one.txt'),
          attachment(randomBytes(13 * 1024 * 1024), 'two.txt'),
        ],
        stop.signal,
        (progress) => {
          if (progress.index === 1)
            setTimeout(() => {
              stop.abort();
            }, 20);
        },
      ),
    ).rejects.toThrow();

    await vi.waitFor(() => {
      expect(server.stored.size).toBe(0);
      expect(server.sessions.size).toBe(0);
    });
  }, 30_000);

  it.each([
    ['the session is being opened', '/chunked/init', 5 * 1024 * 1024],
    ['the file is being scanned', '/complete', 5 * 1024 * 1024],
    ['a small file is being sent', '/files/upload', 1024],
  ])('leaves nothing behind when stopped while %s', async (_name, when, size) => {
    const stop = new AbortController();
    const server = await fileServer({}, (path) => {
      if (path.endsWith(when)) stop.abort();
    });
    const backend = await client(server.url);

    await expect(backend.uploadFile(attachment(randomBytes(size)), stop.signal)).rejects.toThrow();

    await vi.waitFor(() => {
      expect(server.log.some((line) => line.startsWith('DELETE'))).toBe(true);
      expect(server.sessions.size).toBe(0);
      expect(server.stored.size).toBe(0);
    });
  });

  it('refuses a file over the limit before any request', () => {
    const over = attachment(Buffer.alloc(MAX_ATTACHMENT_BYTES + 1));

    expect(chatAttachmentsSchema.safeParse([over]).success).toBe(false);
  });
});
