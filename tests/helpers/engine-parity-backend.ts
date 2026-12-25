import { createServer } from 'node:http';

import { answerFor, createFakeState, FAKE_ACCESS_TOKEN } from '../vscode-e2e/fake-backend';

import type { FakeRequest } from '../vscode-e2e/fake-backend';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

/*
 * One scripted fake model behind BOTH chat engines, on a loopback port: the old
 * one (`POST /chat-messages` and its thread stream) and Runtime V2 (run start,
 * run stream, cancel). The model sees only what each engine put on the wire, so
 * two equal answers mean both engines carried the same things to it. No paid call.
 *
 * A request picks its script with `[s:name]` and names itself with `Q<number>`.
 */

export const SCRIPTS = {
  refusals: {
    quota: { status: 429, code: 'QUOTA_EXCEEDED' },
    cost: { status: 429, code: 'PROVIDER_COST_BUDGET_EXCEEDED' },
    plan: { status: 403, code: 'PLAN_FEATURE_DISABLED' },
    credit: { status: 402, code: 'PAYG_CREDIT_EXHAUSTED' },
    model: { status: 403, code: 'MODEL_NOT_ALLOWED' },
  },
  failureCode: 'PROVIDER_ERROR',
} as const;

export interface Turn {
  readonly engine: 'old' | 'v2';
  readonly threadId: string;
  readonly question: string;
  readonly script: string;
  readonly model: string;
  readonly route: string;
  readonly files: string;
  readonly context: boolean;
  readonly research: string;
  readonly readOnly: boolean;
  /** V2 only: the run was marked as a chat question, so the server gives it chat's apps, files and media. */
  readonly chatTurn: boolean;
  readonly toolNames: readonly string[];
  readonly promptCharacters: number;
}

export interface ParityBackend {
  readonly url: string;
  readonly turns: Turn[];
  readonly stops: string[];
  /** Start fields the server names; undefined plays a server from before them. */
  startFields: Record<string, boolean> | undefined;
  readonly reset: () => void;
  readonly close: () => Promise<void>;
}

export const ALL_START_FIELDS: Readonly<Record<string, boolean>> = {
  chatTurn: true,
  clientIntent: true,
  emptyReadOnlyCatalog: true,
  longPrompt: true,
  readOnly: true,
  research: true,
  routingMode: true,
  workspaceContext: true,
};

/** What the scripted model says: a function of what reached it, so a dropped field shows. */
export function answerText(
  turn: Omit<
    Turn,
    'engine' | 'threadId' | 'readOnly' | 'chatTurn' | 'toolNames' | 'promptCharacters'
  >,
): string {
  if (turn.script === 'empty') return '';
  return [
    `q=${turn.question}`,
    `model=${turn.model}`,
    `route=${turn.route}`,
    `files=${turn.files}`,
    `context=${String(turn.context)}`,
    `research=${turn.research}`,
  ].join(' ');
}

type Json = Record<string, unknown>;

const text = (value: unknown, fallback = ''): string =>
  typeof value === 'string' ? value : fallback;

function turnOf(engine: Turn['engine'], body: Json): Turn {
  const content = text(engine === 'old' ? body.content : body.prompt);
  const provider = text(body.provider, 'AUTO');
  const model = text(body.model, 'AUTO');
  const tools = Array.isArray(body.toolDefinitions) ? (body.toolDefinitions as Json[]) : [];
  return {
    engine,
    threadId: text(body.threadId),
    question: /Q\d+/u.exec(content)?.[0] ?? '',
    script: /\[s:([a-z]+)\]/u.exec(content)?.[1] ?? 'ok',
    model: `${provider}/${model}`,
    route: text(body.routingMode, provider === 'AUTO' ? 'AUTO' : 'MANUAL_MODEL'),
    files: Array.isArray(body.fileIds) ? body.fileIds.join(',') : '',
    context: `${content}${text(body.workspaceContext)}`.includes('<workspace-file '),
    research: text(body.researchMode, 'NONE'),
    readOnly: body.readOnly === true,
    chatTurn: body.chatTurn === true,
    toolNames: tools.map((tool) => text(tool.name)),
    promptCharacters: content.length,
  };
}

const frame = (value: Json): string => `data: ${JSON.stringify(value)}\n\n`;

function oldFrames(turn: Turn): string[] {
  if (turn.script === 'fail') {
    return [frame({ type: 'error', code: SCRIPTS.failureCode, error: 'The model failed.' })];
  }
  const answer = answerText(turn);
  return [
    ...(answer.length === 0 ? [] : [frame({ type: 'content_delta', delta: answer })]),
    frame({ type: 'done' }),
  ];
}

function runEvents(runId: string, turn: Turn): string[] {
  const turnId = `turn-${runId}`;
  const make = (sequence: number, type: string, payload: Json): string =>
    frame({
      schemaVersion: '2.0',
      eventId: `evt-${runId}-${String(sequence).padStart(4, '0')}`,
      runId,
      ...('turnId' in payload ? { turnId } : {}),
      sequence,
      timestamp: new Date().toISOString(),
      type,
      visibility: 'user',
      sensitivity: 'public',
      epochs: { account: 0, workspace: 0, target: 0, policy: 0 },
      payload,
    });
  const head = [make(0, 'run.created', {}), make(1, 'model.turn.started', { turnId })];
  if (turn.script === 'slow') return head;
  if (turn.script === 'fail') {
    const reason = { code: SCRIPTS.failureCode, message: 'The model failed.' };
    return [...head, make(2, 'run.failed', { reason })];
  }
  const answer = answerText(turn);
  return answer.length === 0
    ? [...head, make(2, 'run.completed', {})]
    : [...head, make(2, 'model.delta', { text: answer, turnId }), make(3, 'run.completed', {})];
}

async function readBody(request: IncomingMessage): Promise<Json> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw.length === 0 ? {} : (JSON.parse(raw) as Json);
}

function send(outgoing: ServerResponse, status: number, body: unknown): void {
  outgoing.writeHead(status, { 'Content-Type': 'application/json' });
  outgoing.end(JSON.stringify(body));
}

function openStream(outgoing: ServerResponse): void {
  outgoing.writeHead(200, { 'Content-Type': 'text/event-stream' });
  outgoing.flushHeaders();
}

export async function startParityBackend(): Promise<ParityBackend> {
  const state = createFakeState();
  const turns: Turn[] = [];
  const stops: string[] = [];
  const waiting = new Map<string, ServerResponse>();
  const runs = new Map<string, Turn>();
  let threads = 0;
  const backend = {
    startFields: ALL_START_FIELDS as Record<string, boolean> | undefined,
  };

  const refused = (outgoing: ServerResponse, turn: Turn): boolean => {
    const refusal = (SCRIPTS.refusals as Record<string, { status: number; code: string }>)[
      turn.script
    ];
    if (refusal === undefined) return false;
    send(outgoing, refusal.status, {
      statusCode: refusal.status,
      code: refusal.code,
      message: `Refused: ${refusal.code}`,
    });
    return true;
  };

  const startRun = (outgoing: ServerResponse, body: Json): void => {
    const turn = turnOf('v2', body);
    turns.push(turn);
    if (refused(outgoing, turn)) return;
    const runId = `run-parity-${String(turns.length).padStart(4, '0')}`;
    runs.set(runId, turn);
    send(outgoing, 202, {
      runId,
      generation: 'generation-parity-01',
      messageId: `message-${runId}`,
      sequence: 0,
      replayed: false,
    });
  };

  const oldSend = (outgoing: ServerResponse, body: Json): void => {
    const turn = turnOf('old', body);
    turns.push(turn);
    const stream = waiting.get(turn.threadId);
    if (refused(outgoing, turn)) {
      stream?.end();
      return;
    }
    send(outgoing, 201, {
      id: `message-old-${String(turns.length)}`,
      threadId: turn.threadId,
      role: 'USER',
      content: text(body.content),
    });
    if (turn.script === 'slow') return;
    waiting.delete(turn.threadId);
    stream?.end(oldFrames(turn).join(''));
  };

  const protocol = ({ search, ...request }: FakeRequest, outgoing: ServerResponse): void => {
    const reply = answerFor({ ...request, search: '' }, state);
    const asked = new URLSearchParams(search).get('include') === 'start-fields';
    const fields = asked && backend.startFields !== undefined;
    const body = ('body' in reply ? reply.body : {}) as Json;
    send(outgoing, 200, {
      ...body,
      ...(fields ? { startFields: backend.startFields } : {}),
    });
  };

  const createThread = (_request: FakeRequest, outgoing: ServerResponse): void => {
    threads += 1;
    const id = `thread-parity-${String(threads).padStart(4, '0')}`;
    send(outgoing, 201, { id, title: null });
  };

  const stream = ({ path, search }: FakeRequest, outgoing: ServerResponse): void => {
    const query = new URLSearchParams(search);
    openStream(outgoing);
    if (query.get('protocol') !== 'v2') {
      waiting.set(decodeURIComponent(path.split('/')[3] ?? ''), outgoing);
      return;
    }
    const runId = query.get('runId') ?? '';
    const turn = runs.get(runId);
    if (turn === undefined) outgoing.end();
    else if (turn.script === 'slow') outgoing.write(runEvents(runId, turn).join(''));
    else outgoing.end(runEvents(runId, turn).join(''));
  };

  const fixed: Readonly<Record<string, (request: FakeRequest, out: ServerResponse) => void>> = {
    'GET /agent/runtime/protocol': protocol,
    'POST /chat-threads': createThread,
    'POST /chat-messages/runtime/runs': (request, outgoing) => {
      startRun(outgoing, request.body as Json);
    },
    'POST /chat-messages': (request, outgoing) => {
      oldSend(outgoing, request.body as Json);
    },
  };

  const route = (request: FakeRequest, outgoing: ServerResponse): void => {
    const { method, path } = request;
    const handler = fixed[`${method} ${path}`];
    if (handler !== undefined) {
      handler(request, outgoing);
      return;
    }
    if (method === 'GET' && path.startsWith('/chat-messages/stream/')) {
      stream(request, outgoing);
      return;
    }
    if (path.endsWith('/cancel')) stops.push(path);
    const reply = answerFor(request, state);
    if ('stream' in reply) send(outgoing, 500, {});
    else send(outgoing, reply.status, reply.body);
  };

  const server = createServer((incoming, outgoing) => {
    void (async () => {
      const url = new URL(incoming.url ?? '/', 'http://fake');
      if (incoming.headers.authorization !== `Bearer ${FAKE_ACCESS_TOKEN}`) {
        send(outgoing, 401, { message: 'no token' });
        return;
      }
      route(
        {
          method: incoming.method ?? 'GET',
          path: url.pathname.replace(/^\/api\/v1/u, ''),
          search: url.search,
          body: await readBody(incoming),
        },
        outgoing,
      );
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return Object.assign(backend, {
    url: `http://127.0.0.1:${String(port)}`,
    turns,
    stops,
    reset: () => {
      turns.length = 0;
      stops.length = 0;
      runs.clear();
      for (const stream of waiting.values()) stream.end();
      waiting.clear();
      backend.startFields = ALL_START_FIELDS;
    },
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => {
          resolve();
        });
      }),
  });
}
