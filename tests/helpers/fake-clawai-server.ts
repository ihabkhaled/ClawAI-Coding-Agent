import { createServer } from 'node:http';

import type { IncomingMessage, Server, ServerResponse } from 'node:http';

export interface FakeFile {
  readonly bytes: Uint8Array;
  readonly contentType: string;
}

/** What the fake saw, so a test can say which requests the extension really made. */
export interface FakeLog {
  readonly requests: string[];
  readonly exports: { format: string; content: string; auth: string | undefined }[];
  readonly downloads: (string | undefined)[];
}

export interface FakeServer {
  readonly url: string;
  readonly log: FakeLog;
  /** Documents are keyed by lower-case format (`pdf`); media by `file-image`, `file-audio`, `file-video`. */
  readonly setFile: (key: string, file: FakeFile) => void;
  readonly close: () => Promise<void>;
}

const MODELS = [
  { provider: 'GEMINI', modelKey: 'gemini-2.5-flash-image', lifecycle: 'ACTIVE' },
  { provider: 'GEMINI', modelKey: 'veo-3.0-fast-generate', lifecycle: 'ACTIVE' },
  { provider: 'GEMINI', modelKey: 'gemini-2.5-flash-preview-tts', lifecycle: 'ACTIVE' },
];
const KIND_OF_ROUTE: Record<string, string> = { images: 'image', videos: 'video', audio: 'audio' };

async function bodyOf(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const part of request) chunks.push(Buffer.from(part as Uint8Array));
  return Buffer.concat(chunks).toString('utf8');
}

function json(response: ServerResponse, body: unknown, status = 200): void {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(body));
}

function sendFile(response: ServerResponse, file: FakeFile | undefined): void {
  if (file === undefined) {
    json(response, { message: 'no such file' }, 404);
    return;
  }
  response.writeHead(200, {
    'content-type': file.contentType,
    'content-length': file.bytes.length,
  });
  response.end(Buffer.from(file.bytes));
}

interface Call {
  readonly request: IncomingMessage;
  readonly response: ServerResponse;
  readonly method: string;
  readonly path: string;
  readonly parts: readonly string[];
}

/** A local stand-in for the ClawAI routes the file and media tools call. It never leaves this machine. */
export async function startFakeClawAi(): Promise<FakeServer> {
  const log: FakeLog = { requests: [], exports: [], downloads: [] };
  const files = new Map<string, FakeFile>();
  const exportFormat = new Map<string, string>();
  let counter = 0;
  let lastKind = 'image';
  const nextId = (prefix: string): string => `${prefix}${String((counter += 1))}`;

  const documents = async (call: Call): Promise<boolean> => {
    const { request, response, method, path, parts } = call;
    if (method === 'POST' && path === '/file-generations/export') {
      const body = JSON.parse(await bodyOf(request)) as { content: string; format: string };
      log.exports.push({ ...body, auth: request.headers.authorization });
      const id = nextId('g');
      exportFormat.set(id, body.format.toLowerCase());
      json(response, { generationId: id });
      return true;
    }
    if (parts[0] !== 'file-generations') return false;
    const file = files.get(exportFormat.get(parts[1] ?? '') ?? '');
    if (parts[2] === 'assets') {
      log.downloads.push(request.headers.authorization);
      sendFile(response, file);
    } else {
      const assets = [{ id: 'a1', sizeBytes: file?.bytes.length ?? null }];
      json(response, { status: 'COMPLETED', assets });
    }
    return true;
  };

  const chat = async (call: Call): Promise<boolean> => {
    const { request, response, method, path, parts } = call;
    if (path === '/connectors/available-models') json(response, MODELS);
    else if (method === 'POST' && path === '/chat-threads') json(response, { id: nextId('t') });
    else if (method === 'PATCH' && parts[0] === 'chat-threads') json(response, {});
    else if (method === 'POST' && path === '/chat-messages') {
      const { content } = JSON.parse(await bodyOf(request)) as { content: string };
      if (/video/iu.test(content)) lastKind = 'video';
      else lastKind = /speech audio/iu.test(content) ? 'audio' : 'image';
      json(response, { id: 'm1' });
    } else if (parts[0] === 'chat-messages' && parts[1] === 'thread') {
      const metadata = { type: `${lastKind}_generation`, generationId: `gen-${lastKind}` };
      json(response, { data: [{ role: 'ASSISTANT', content: '', metadata }] });
    } else return false;
    return true;
  };

  const media = (call: Call): boolean => {
    const { request, response, parts } = call;
    const kind = KIND_OF_ROUTE[parts[0] ?? ''];
    if (kind !== undefined && parts.length === 2) {
      const downloadUrl = `/api/v1/files/download/file-${kind}`;
      json(response, { status: 'COMPLETED', asset: { downloadUrl, width: 2, height: 2 } });
      return true;
    }
    if (parts[0] !== 'files' || parts[1] !== 'download') return false;
    log.downloads.push(request.headers.authorization);
    sendFile(response, files.get(parts[2] ?? ''));
    return true;
  };

  const server: Server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://local');
    const method = request.method ?? 'GET';
    log.requests.push(`${method} ${url.pathname}`);
    const call: Call = {
      request,
      response,
      method,
      path: url.pathname,
      parts: url.pathname.split('/').filter(Boolean),
    };
    documents(call)
      .then(async (done) => done || (await chat(call)) || media(call))
      .then((done) => {
        if (!done) json(response, { message: 'not found' }, 404);
      })
      .catch((error: unknown) => {
        json(response, { message: String(error) }, 500);
      });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;
  return {
    url: `http://127.0.0.1:${String(port)}`,
    log,
    setFile: (key, file) => files.set(key, file),
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => {
          resolve();
        });
      }),
  };
}
