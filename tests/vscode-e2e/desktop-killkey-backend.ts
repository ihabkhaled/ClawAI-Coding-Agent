import { createServer } from 'node:http';

import { answerFor, createFakeState } from './fake-backend';

import type { FakeBackend, FakeReply, FakeRequest } from './fake-backend';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * A fake backend whose one run asks for `desktop.screen` calls and keeps its event stream open,
 * so the real editor really starts a desktop and types in it. No model and no account.
 */
const API = '/api/v1';
const TYPED = 'clawai '.repeat(70);

export interface DesktopBackend extends FakeBackend {
  /** How many tool results came back, and whether the run was told to stop. */
  readonly results: () => number;
  readonly cancelled: () => boolean;
}

interface Run {
  stream: ServerResponse | undefined;
  sequence: number;
  epochs: unknown;
  results: number;
  cancelled: boolean;
}

const RUN_ID = 'run-fake-0001';

/** What a signed-in user with screen control allowed gets from the real server. */
const POLICY = {
  allowedTools: [],
  allowedModels: [],
  maximumRisk: 'R4',
  deniedEffects: [],
  requireApproval: [],
  maximumRetentionDays: 3_650,
  minimumPermissionMode: null,
  rules: [],
  trust: { repositories: [], domains: [], commands: [] },
  mcpServers: { allow: [], deny: [] },
  desktopUse: 'allow',
};

function emit(run: Run, type: string, payload: Record<string, unknown>, turnId?: string): void {
  const event = {
    schemaVersion: '2.0',
    eventId: `evt-${RUN_ID}-${String(run.sequence).padStart(4, '0')}`,
    runId: RUN_ID,
    ...(turnId === undefined ? {} : { turnId }),
    sequence: run.sequence,
    timestamp: new Date().toISOString(),
    type,
    visibility: 'user',
    sensitivity: 'public',
    epochs: run.epochs,
    payload,
  };
  run.sequence += 1;
  run.stream?.write(`data: ${JSON.stringify(event)}\n\n`);
}

/** Look at the windows first, then type slowly, so the stop key has input to stop. */
function askForTool(run: Run, turnId: string): void {
  const typing = run.results > 0;
  const operation = typing ? 'type' : 'windows';
  const invocationId = `invocation-fake-${String(run.results + 1).padStart(4, '0')}`;
  const invocation = {
    schemaVersion: '2.0',
    invocationId,
    runId: RUN_ID,
    turnId,
    toolName: 'desktop.screen',
    toolVersion: '1.0.0',
    operation,
    arguments: typing ? { text: TYPED, delayMs: 100 } : {},
    targetId: 'target:desktop-container',
    epochs: run.epochs,
    idempotencyKey: `idempotency-${invocationId}`,
    requestedAt: new Date().toISOString(),
  };
  emit(run, 'model.turn.started', { turnId }, turnId);
  emit(run, 'tool.requested', { invocationId, invocation, operation, toolName: 'desktop.screen' });
  emit(run, 'tool.started', { invocationId });
}

async function readBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  const text = Buffer.concat(chunks).toString('utf8');
  return text.length === 0 ? undefined : (JSON.parse(text) as unknown);
}

interface PostedResult {
  readonly result?: {
    readonly invocationId: string;
    readonly status: string;
    readonly continuation?: { readonly nextTurnId?: string };
    readonly receipt: Record<string, unknown>;
  };
}

function onResult(run: Run, body: PostedResult): void {
  run.results += 1;
  const { result } = body;
  if (result === undefined || run.cancelled) return;
  const { durationMs, outputBytes, receiptId, redactionApplied, truncated } = result.receipt;
  emit(run, 'tool.completed', {
    invocationId: result.invocationId,
    receipt: { durationMs, outputBytes, receiptId, redactionApplied, truncated },
    status: result.status,
  });
  const next = result.continuation?.nextTurnId;
  if (next !== undefined && run.results === 1) askForTool(run, next);
}

/** The routes the shared fake does not serve. Returns false when it should. */
function handled(run: Run, request: FakeRequest, outgoing: ServerResponse): boolean {
  const json = (status: number, body: unknown): boolean => {
    outgoing.writeHead(status, { 'Content-Type': 'application/json' });
    outgoing.end(JSON.stringify(body));
    return true;
  };
  if (request.path === '/agent/organizations/policy/effective') return json(200, POLICY);
  if (request.path === '/chat-messages/runtime/runs' && request.method === 'POST') {
    run.epochs = (request.body as { epochs?: unknown }).epochs;
    return false;
  }
  if (request.path === `/chat-messages/runtime/runs/${RUN_ID}/results`) {
    onResult(run, request.body as PostedResult);
  }
  if (request.path === `/chat-messages/runtime/runs/${RUN_ID}/cancel`) run.cancelled = true;
  if (!request.path.startsWith('/chat-messages/stream/')) return false;
  if (!request.search.includes('protocol=v2')) return false;
  outgoing.writeHead(200, { 'Content-Type': 'text/event-stream' });
  run.stream = outgoing;
  if (run.sequence === 0) {
    emit(run, 'run.created', {});
    askForTool(run, 'turn-fake-0001');
  }
  return true;
}

export async function startDesktopBackend(): Promise<DesktopBackend> {
  const state = createFakeState('unused');
  const requests: FakeRequest[] = [];
  const run: Run = { stream: undefined, sequence: 0, epochs: {}, results: 0, cancelled: false };
  const server: Server = createServer((incoming, outgoing) => {
    void (async () => {
      const url = new URL(incoming.url ?? '/', 'http://fake');
      const logged: FakeRequest = {
        method: incoming.method ?? 'GET',
        path: url.pathname.startsWith(API) ? url.pathname.slice(API.length) : url.pathname,
        search: url.search,
        body: await readBody(incoming),
      };
      requests.push(logged);
      if (handled(run, logged, outgoing)) return;
      const reply: FakeReply = answerFor(logged, state);
      outgoing.writeHead(reply.status, { 'Content-Type': 'application/json' });
      outgoing.end(JSON.stringify('body' in reply ? reply.body : {}));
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
    results: () => run.results,
    cancelled: () => run.cancelled,
    setAnswer: () => undefined,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => {
          resolve();
        });
      }),
  };
}
