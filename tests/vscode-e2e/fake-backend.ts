import { createHash } from 'node:crypto';
import { createServer } from 'node:http';

import type { IncomingMessage, Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * A fake ClawAI backend for the real-editor lane: a user can sign in and get a
 * scripted answer with no account and no paid call.
 *
 * Every body has the exact shape the extension's zod schemas accept
 * (src/backend/contracts.ts, backend-client.types.ts, runtime-protocol.schemas.ts).
 * The pure part, `answerFor`, is unit tested without a socket; `startFakeBackend`
 * only puts it on a loopback port under `/api/v1`, like the real one.
 *
 * The editor accepts a plain `http://127.0.0.1` address (src/core/configuration.ts allows http for
 * loopback hosts only), so the settings from `fakeBackendSettings` are all a launch needs.
 */
export interface FakeRequest {
  readonly method: string;
  readonly path: string;
  readonly search: string;
  readonly body: unknown;
  readonly auth?: string;
}

export interface FakeInit {
  readonly callbackUri: string;
  readonly state: string;
  readonly codeChallenge: string;
  readonly requestId: string;
}

export interface FakeState {
  answer: string;
  runCount: number;
  /** False plays a server from before the optional run-start fields. */
  startFields: boolean;
  /** True plays a server that runs the research of a run (it also takes a run with no tools). */
  researchRuns?: boolean;
  init?: FakeInit;
  readonly codes: Map<string, string>;
}

export type FakeReply =
  | { readonly status: number; readonly body: unknown }
  | { readonly status: 200; readonly stream: readonly string[] };

export interface FakeBackend {
  /** The address for `clawAI.backendCustomUrl`: no `/api/v1`, the extension adds it. */
  readonly url: string;
  readonly apiUrl: string;
  readonly requests: FakeRequest[];
  readonly state: FakeState;
  readonly setAnswer: (text: string) => void;
  readonly close: () => Promise<void>;
}

export const FAKE_ACCESS_TOKEN = 'fake-access-token-for-the-editor-lane';
export const FAKE_MODEL_NAME = 'Fake Claude';
const API = '/api/v1';
const ZERO_EPOCHS = { account: 0, workspace: 0, target: 0, policy: 0 };

export function createFakeState(answer = 'This is the scripted fake answer.'): FakeState {
  return { answer, runCount: 0, startFields: true, codes: new Map() };
}

/** The user settings that point a launched editor at the fake and keep it off the real site. */
export function fakeBackendSettings(backend: Pick<FakeBackend, 'url'>): Record<string, string> {
  return {
    'clawAI.backendEnvironment': 'CUSTOM',
    'clawAI.backendCustomUrl': backend.url,
    // The authorization page is opened from this address; left at the default it is claw-ai.co.
    'clawAI.frontendEnvironment': 'CUSTOM',
    'clawAI.frontendCustomUrl': backend.url,
  };
}

function tokens(): Record<string, unknown> {
  return {
    accessToken: FAKE_ACCESS_TOKEN,
    refreshToken: 'fake-refresh-token-for-the-editor-lane',
    expiresIn: 3_600,
    refreshExpiresIn: 2_592_000,
    tokenType: 'Bearer',
  };
}

const PROFILE = {
  id: 'user-fake-1',
  email: 'fake.user@example.com',
  username: 'fakeuser',
  role: 'USER',
  permissions: [],
  mustChangePassword: false,
  languagePreference: 'en',
  appearancePreference: 'dark',
};

const MODELS = [
  { key: 'fake-claude', provider: 'anthropic', name: FAKE_MODEL_NAME },
  { key: 'fake-gemini', provider: 'google', name: 'Fake Gemini' },
];

function connectorModels(): unknown[] {
  return MODELS.map((model) => ({
    id: `model-${model.key}`,
    connectorId: `connector-${model.provider}`,
    provider: model.provider,
    modelKey: model.key,
    displayName: model.name,
    lifecycle: 'ACTIVE',
    supportsStreaming: true,
    supportsTools: true,
    supportsVision: false,
    supportsAudio: false,
    supportsStructuredOutput: true,
    maxContextTokens: 200_000,
  }));
}

function entitlements(): unknown {
  return {
    userId: PROFILE.id,
    role: 'USER',
    isAdmin: false,
    permissions: [],
    plan: { id: 'plan-fake', slug: 'pro', name: 'Fake Pro', featureGates: {} },
    allowedModels: MODELS.map((model) => ({
      provider: model.provider,
      model: model.key,
      isAllowed: true,
      allowAsPrimary: true,
      allowAsFallback: true,
      allowAsJudge: true,
      allowInCompare: true,
      dailyTokenLimitOverride: null,
    })),
    allowedProviders: MODELS.map((model) => model.provider),
    quota: { dailyLimit: 1_000_000, used: 0, remaining: 1_000_000, unlimited: false },
  };
}

function usage(): unknown {
  const window = (periodKey: string): unknown => ({
    used: 0,
    limit: 1_000_000,
    remaining: 1_000_000,
    periodKey,
  });
  return { day: window('day'), week: window('week'), month: window('month'), features: [] };
}

const EMPTY_PAGE = { data: [], meta: { total: 0, page: 1, limit: 100, totalPages: 0 } };

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function pad(value: number): string {
  return String(value).padStart(4, '0');
}

/**
 * The Runtime V2 frames of one scripted run, each one a complete strict event:
 * run.created at sequence 0, a turn, the answer, then run.completed.
 */
export function runFrames(
  runId: string,
  answer: string,
  epochs: Record<string, number> = ZERO_EPOCHS,
  now: Date = new Date(),
): string[] {
  const turnId = `turn-${runId}`;
  const make = (sequence: number, type: string, payload: Record<string, unknown>): string => {
    const event = {
      schemaVersion: '2.0',
      eventId: `evt-${runId}-${pad(sequence)}`,
      runId,
      ...('turnId' in payload ? { turnId } : {}),
      sequence,
      timestamp: now.toISOString(),
      type,
      visibility: 'user',
      sensitivity: 'public',
      epochs,
      payload,
    };
    return `data: ${JSON.stringify(event)}\n\n`;
  };
  return [
    make(0, 'run.created', {}),
    make(1, 'model.turn.started', { turnId }),
    make(2, 'model.delta', { text: answer, turnId }),
    make(3, 'run.completed', {}),
  ];
}

function sha256Url(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('base64url');
}

function authorize(request: FakeRequest, state: FakeState): FakeReply {
  const body = record(request.body);
  if (request.path === '/auth/vscode/authorize/init') {
    const requestId = `fake-authorization-request-${pad(state.codes.size + 1)}-padding-padding`;
    state.init = {
      callbackUri: String(body.callbackUri),
      state: String(body.state),
      codeChallenge: String(body.codeChallenge),
      requestId,
    };
    return {
      status: 200,
      body: {
        authorizationPath: `/authorize/vscode?requestId=${requestId}`,
        expiresIn: 600,
        requestId,
      },
    };
  }
  const challenge = state.codes.get(String(body.code));
  if (challenge === undefined || challenge !== sha256Url(String(body.codeVerifier))) {
    return { status: 400, body: { message: 'Unknown code or wrong verifier' } };
  }
  return { status: 200, body: { tokens: tokens() } };
}

const PROTOCOL = {
  versions: ['2.0'],
  preferred: '2.0',
  transports: ['sse'],
  features: { capabilityManifest: true, orderedRunEvents: true, toolExecution: true },
  limits: { maxEventBytes: 1_048_576, maxActiveRuns: 8 },
};

/** Named only when the client asks, as the real server does, so an older strict client is unaffected. */
const START_FIELDS = {
  chatTurn: true,
  clientIntent: true,
  readOnly: true,
  research: true,
  routingMode: true,
  workspaceContext: true,
};

function protocolReply(request: FakeRequest, state: FakeState): FakeReply {
  const asked = new URLSearchParams(request.search).get('include') === 'start-fields';
  const fields =
    state.researchRuns === true ? { ...START_FIELDS, emptyReadOnlyCatalog: true } : START_FIELDS;
  return ok(asked && state.startFields ? { ...PROTOCOL, startFields: fields } : PROTOCOL);
}

type Handler = (request: FakeRequest, state: FakeState) => FakeReply;

const ok = (body: unknown): FakeReply => ({ status: 200, body });

/** Routes with a fixed method and path. */
const FIXED_ROUTES: Readonly<Record<string, Handler>> = {
  'POST /auth/vscode/authorize/init': authorize,
  'POST /auth/vscode/authorize/exchange': authorize,
  'POST /auth/refresh': () => ok({ tokens: tokens() }),
  'POST /auth/logout': () => ok({ ok: true }),
  'GET /auth/me': () => ok(PROFILE),
  'GET /auth/me/entitlements': () => ok(entitlements()),
  'GET /auth/me/usage': () => ok(usage()),
  'GET /connectors/available-models': () => ok(connectorModels()),
  'GET /routing/models': () => ok(EMPTY_PAGE),
  'GET /ollama/models': () => ok(EMPTY_PAGE),
  'GET /chat-threads': () => ok(EMPTY_PAGE),
  'GET /llamacpp/catalog': () => ok({ data: [], total: 0, nextCursor: null }),
  'GET /agent/runtime/protocol': protocolReply,
  'POST /chat-threads': () => ({ status: 201, body: { id: 'thread-fake-0001', title: null } }),
  'POST /chat-messages/runtime/runs': (_request, state) => {
    state.runCount += 1;
    return {
      status: 202,
      body: {
        runId: `run-fake-${pad(state.runCount)}`,
        generation: 'generation-fake-0001',
        messageId: `message-fake-${pad(state.runCount)}`,
        sequence: 0,
        replayed: false,
      },
    };
  },
  'POST /chat-messages': (request, state) => ({
    status: 201,
    body: {
      id: 'message-fake-plain',
      threadId: String(record(request.body).threadId ?? 'thread-fake-0001'),
      role: 'ASSISTANT',
      content: state.answer,
    },
  }),
};

function patchedThread(request: FakeRequest): FakeReply | undefined {
  if (request.method !== 'PATCH' || !request.path.startsWith('/chat-threads/')) return undefined;
  return ok({ id: request.path.split('/')[2] });
}

function runCommand(request: FakeRequest): FakeReply | undefined {
  const match = /^\/chat-messages\/runtime\/runs\/([^/]+)\/(results|steering|cancel)$/u.exec(
    request.path,
  );
  if (match === null || request.method !== 'POST') return undefined;
  const [, runId = '', command = ''] = match;
  return {
    status: 202,
    body: { runId, sequence: 1, eventId: `evt-ack-${command}-0001`, replayed: false },
  };
}

function runStream(request: FakeRequest, state: FakeState): FakeReply | undefined {
  if (!request.path.startsWith('/chat-messages/stream/')) return undefined;
  const query = new URLSearchParams(request.search);
  if (query.get('protocol') !== 'v2') return undefined;
  const runId = query.get('runId') ?? `run-fake-${pad(state.runCount)}`;
  return { status: 200, stream: runFrames(runId, state.answer, ZERO_EPOCHS) };
}

/** What the backend answers to one request. Pure: no socket, no clock except `runFrames`. */
export function answerFor(request: FakeRequest, state: FakeState): FakeReply {
  const fixed = FIXED_ROUTES[`${request.method} ${request.path}`];
  if (fixed !== undefined) return fixed(request, state);
  return (
    patchedThread(request) ??
    runCommand(request) ??
    runStream(request, state) ?? {
      // Harmless, and logged by the caller, so a route the extension needs but this lacks is visible.
      status: 404,
      body: { message: `The fake backend has no route for ${request.method} ${request.path}` },
    }
  );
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

export async function startFakeBackend(
  options: { readonly answer?: string } = {},
): Promise<FakeBackend> {
  const state = createFakeState(options.answer);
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
      const reply = answerFor(logged, state);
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

/**
 * The browser half of sign-in: the real flow ends with the approved page redirecting to the
 * extension's loopback server with `code` and `state`. Call it after the extension called init.
 */
export async function completeSignIn(backend: FakeBackend): Promise<void> {
  const init = backend.state.init;
  if (init === undefined) throw new Error('The extension has not called authorize/init yet');
  const code = `fake-code-${init.requestId.slice(-12)}`;
  backend.state.codes.set(code, init.codeChallenge);
  const callback = new URL(init.callbackUri);
  callback.searchParams.set('code', code);
  callback.searchParams.set('state', init.state);
  // The extension holds this response until it has traded the code for tokens.
  const response = await fetch(callback, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok)
    throw new Error(`The loopback callback refused the sign-in: ${String(response.status)}`);
}
