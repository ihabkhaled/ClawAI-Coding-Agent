import { describe, expect, it, vi } from 'vitest';

import { httpVision } from '../../src/sdk/vision-port-http';
import { redRectanglePng } from '../helpers/png-fixture';

import type { VisionAskInput } from '../../src/sdk/vision-tool.types';

/*
 * The SDK's image question on both engines (row 10 of the legacy retirement check
 * list): the same scripted model behind `POST /chat-messages` and a Runtime V2 run
 * with no tool, compared by answer and by what reached the model.
 */

type Json = Record<string, unknown>;

interface Script {
  readonly answer: string;
  readonly failure?: { code: string; message: string } | undefined;
  readonly refusal?: { status: number; code: string } | undefined;
  readonly hang?: boolean;
  readonly startFields?: Json | undefined;
}

const FIELDS: Json = { emptyReadOnlyCatalog: true, readOnly: true };

function json(status: number, value: unknown): Response {
  return new Response(JSON.stringify(value), { status });
}

function frames(script: Script): string {
  const events: [string, Json][] = [['run.created', {}]];
  if (script.failure !== undefined) events.push(['run.failed', { reason: script.failure }]);
  else {
    if (script.answer.length > 0) events.push(['model.delta', { text: script.answer }]);
    events.push(['run.completed', {}]);
  }
  return events
    .map(([type, payload], sequence) => `data: ${JSON.stringify({ type, payload, sequence })}\n\n`)
    .join('');
}

function bodyOf(init: RequestInit): Json | undefined {
  return typeof init.body === 'string' ? (JSON.parse(init.body) as Json) : undefined;
}

/** A stream that says nothing until the reader gives up. */
function silentStream(signal: AbortSignal | null | undefined): Response {
  return new Response(
    new ReadableStream({
      start(controller) {
        signal?.addEventListener('abort', () => {
          controller.error(new Error('aborted'));
        });
      },
    }),
  );
}

function storedReply({ answer, failure }: Script): Json {
  return {
    id: 'a1',
    role: 'ASSISTANT',
    content: failure?.message ?? answer,
    metadata: {
      sourceMessageId: 'user-1',
      ...(failure === undefined ? {} : { error: true, errorCode: failure.code }),
    },
  };
}

function server(script: Script) {
  const calls: { path: string; method: string; body: Json | undefined }[] = [];
  const reply = (): Json => storedReply(script);
  const refused = (): Response | undefined =>
    script.refusal === undefined
      ? undefined
      : json(script.refusal.status, { code: script.refusal.code, message: 'Refused' });
  const listing = (): Response => json(200, { data: script.hang === true ? [] : [reply()] });
  const stream = (signal: AbortSignal | null | undefined): Response =>
    script.hang === true ? silentStream(signal) : new Response(frames(script));
  const routes: Record<string, (signal: AbortSignal | null | undefined) => Response> = {
    'GET /agent/runtime/protocol': () =>
      json(200, script.startFields === undefined ? {} : { startFields: script.startFields }),
    'POST /files/upload': () => json(201, { id: 'file-1' }),
    'POST /chat-threads': () => json(201, { id: 'thread-1' }),
    'POST /chat-messages': () => refused() ?? json(201, { id: 'user-1' }),
    'POST /chat-messages/runtime/runs': () =>
      refused() ?? json(202, { runId: 'run-0001', generation: 'generation-01' }),
    'GET /chat-messages/thread/thread-1': listing,
    'GET /chat-messages/stream/thread-1': stream,
  };
  const fetcher = (async (input: string, init: RequestInit = {}) => {
    const url = new URL(input);
    const path = url.pathname.replace('/api/v1', '');
    const method = init.method ?? 'GET';
    calls.push({ path: `${path}${url.search}`, method, body: bodyOf(init) });
    return routes[`${method} ${path}`]?.(init.signal) ?? json(200, {});
  }) as unknown as typeof fetch;
  return { fetcher, calls };
}

const ask = (mimeType: string): VisionAskInput => ({
  image: {
    bytes: redRectanglePng(),
    mimeType: mimeType as VisionAskInput['image']['mimeType'],
    filename: 'red.png',
    stripped: false,
  },
  question: 'What colour is this?',
  model: { provider: 'OPENAI', modelKey: 'gpt-4.1-mini', supportsVision: true },
});

const SEND_PATHS: ReadonlySet<string> = new Set(['/chat-messages', '/chat-messages/runtime/runs']);

/** The one call that asks the model, on either engine. */
function isSend(call: { method: string; path: string }): boolean {
  return call.method === 'POST' && SEND_PATHS.has(call.path);
}

async function run(runtimeV2: boolean, script: Script, mime = 'image/png', signal?: AbortSignal) {
  const fake = server(script);
  const port = httpVision(
    'http://claw.test/api/v1',
    () => 'token',
    fake.fetcher,
    { pollMs: 1, answerTimeoutMs: 40 },
    { runtimeV2 },
  );
  let answer: string | undefined;
  let failure: string | undefined;
  try {
    answer = await port.ask(ask(mime), signal);
  } catch (error: unknown) {
    const named = error as { code?: string; message: string };
    failure = named.code ?? named.message;
  }
  return { answer, failure, send: fake.calls.find(isSend), calls: fake.calls };
}

const SCRIPTS: [string, Script][] = [
  ['an answer', { answer: 'A red rectangle.' }],
  ['a long answer', { answer: 'red '.repeat(2_000).trim() }],
  ['an empty answer', { answer: '' }],
  ['a model failure', { answer: '', failure: { code: 'PROVIDER_ERROR', message: 'No.' } }],
  ['a quota refusal', { answer: '', refusal: { status: 429, code: 'QUOTA_EXCEEDED' } }],
  ['a plan refusal', { answer: '', refusal: { status: 403, code: 'PLAN_FEATURE_DISABLED' } }],
  ['a credit refusal', { answer: '', refusal: { status: 402, code: 'PAYG_CREDIT_EXHAUSTED' } }],
  ['no answer in time', { answer: '', hang: true }],
];
const MIMES = ['image/png', 'image/jpeg', 'image/webp'];

/** What the run start must carry, given what the older send carried. */
function carriedByRun(older: Json): Json {
  return {
    fileIds: older.fileIds,
    provider: older.provider,
    model: older.model,
    prompt: older.content,
    toolDefinitions: [],
    readOnly: true,
  };
}

describe('SDK image reading on both engines', () => {
  it.each(MIMES.flatMap((mime) => SCRIPTS.map(([name, script]) => [mime, name, script] as const)))(
    '%s with %s',
    async (mime, _name, script) => {
      const old = await run(false, { ...script, startFields: FIELDS }, mime);
      const next = await run(true, { ...script, startFields: FIELDS }, mime);

      expect(old.send?.path).toBe('/chat-messages');
      expect(next.send?.path).toBe('/chat-messages/runtime/runs');
      expect(next.answer).toBe(old.answer);
      expect(next.failure).toBe(old.failure);
      expect(next.send?.body).toMatchObject(carriedByRun(old.send?.body ?? {}));
      // The throwaway thread and file are removed on both.
      for (const result of [old, next]) {
        expect(result.calls.filter((call) => call.method === 'DELETE')).toHaveLength(2);
      }
    },
  );

  it('asks the older engine when the option is off', async () => {
    const result = await run(false, { answer: 'Red.', startFields: FIELDS });
    expect(result.calls.some((call) => call.path.startsWith('/agent/runtime/protocol'))).toBe(
      false,
    );
  });

  it.each([
    ['no start fields', undefined],
    ['no empty catalog', { readOnly: true }],
    ['no read-only', { emptyReadOnlyCatalog: true }],
  ])('asks the older engine on a server with %s', async (_name, startFields) => {
    const result = await run(true, { answer: 'Red.', startFields });
    expect(result.send?.path).toBe('/chat-messages');
    expect(result.answer).toBe('Red.');
  });

  it('stops the run on the server when nobody waits for it any more', async () => {
    const stop = new AbortController();
    const running = run(
      true,
      { answer: '', hang: true, startFields: FIELDS },
      'image/png',
      stop.signal,
    );
    await vi.waitFor(() => undefined);
    setTimeout(() => {
      stop.abort();
    }, 10);
    const result = await running;

    expect(result.answer).toBeUndefined();
    expect(
      result.calls.filter((call) => call.path.includes('/runtime/runs/run-0001/cancel')),
    ).toHaveLength(1);
  });
});
