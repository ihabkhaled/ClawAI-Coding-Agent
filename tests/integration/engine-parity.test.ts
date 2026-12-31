import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const user = vi.hoisted(() => ({ newEngine: false }));

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...values: unknown[]) =>
      message.replace(/\{(\d+)\}/gu, (_, index: string) => String(values[Number(index)])),
  },
  workspace: {
    getConfiguration: () => ({ inspect: () => ({ globalValue: user.newEngine }) }),
  },
  commands: { executeCommand: async () => undefined },
  window: { showWarningMessage: async () => undefined },
}));

import { answerOnRuntime } from '../../src/services/chat-participant-runtime';
import { ChatService } from '../../src/services/chat-service';
import { runtimeChatPort } from '../../src/services/runtime-chat';
import { runtimeOneAnswer } from '../../src/services/runtime-one-answer';
import { streamedAnswer } from '../../src/services/streamed-answer';
import { ALL_START_FIELDS, startParityBackend } from '../helpers/engine-parity-backend';
import { panel, runStudio, runtimeParts } from '../helpers/engine-parity-client';

import type { RoutingMode } from '../../src/core/configuration';
import type { ContextMode } from '../../src/core/context-mode';
import type { ResearchMode } from '../../src/core/research-mode';
import type { ParityBackend, Turn } from '../helpers/engine-parity-backend';
import type { PanelOptions, Seen } from '../helpers/engine-parity-client';

/*
 * Every kind of request, sent once on the old engine and once on Runtime V2 to one
 * scripted model, then compared: what the person sees and what reached the model.
 * No paid call. What it covers: docs/plans/2026-11-29-legacy-chat-retirement-checklist.md.
 *
 * It proves the CLIENT and the wire. It cannot prove what the real server does with
 * a run; that is the live round in the retirement check list.
 */

let backend: ParityBackend;
let cases = 0;

beforeAll(async () => {
  backend = await startParityBackend();
});
beforeEach(() => {
  backend.reset();
  user.newEngine = false;
  cases += 1;
});
afterAll(async () => {
  await backend.close();
});

const CONTEXTS: readonly ContextMode[] = ['none', 'file', 'selection', 'workspace'];
const ROUTES: readonly RoutingMode[] = ['AUTO', 'COST_SAVER', 'MANUAL_MODEL'];
const REFUSALS = ['quota', 'cost', 'plan', 'credit', 'model'] as const;
const OUTCOMES = ['ok', 'fail', ...REFUSALS] as const;
const RESEARCH: readonly ResearchMode[] = ['SEARCH', 'SEARCH_FETCH', 'SEARCH_EXTRACT'];

function product<A, B>(a: readonly A[], b: readonly B[]): [A, B][] {
  return a.flatMap((left) => b.map((right): [A, B] => [left, right]));
}

interface Request {
  readonly context?: ContextMode;
  readonly route?: RoutingMode;
  readonly script?: string;
  readonly files?: readonly string[];
  readonly research?: ResearchMode;
  readonly words?: string;
}

/** What one engine did: the screen, and the call the model got. */
interface Result {
  readonly seen: Seen;
  readonly turns: readonly Turn[];
}

const content = (request: Request, question = 'Q1'): string =>
  `${question} [s:${request.script ?? 'ok'}] ${request.words ?? 'What does this export?'}`;

const promptInput = (request: Request, requestId: string, question = 'Q1') => ({
  content: content(request, question),
  contextMode: request.context ?? 'none',
  requestId,
  ...(request.research === undefined ? {} : { researchMode: request.research }),
  ...(request.files === undefined
    ? {}
    : { attachments: request.files.map((name) => ({ name, size: 10 })) as never }),
});

async function on(
  newEngine: boolean,
  request: Request,
  options: PanelOptions = {},
): Promise<Result> {
  user.newEngine = newEngine;
  backend.turns.length = 0;
  const subject = await panel(backend, { routingMode: request.route ?? 'AUTO', ...options });
  await subject.service.send(promptInput(request, 'request-0001'));
  return { seen: subject.seen('request-0001'), turns: [...backend.turns] };
}

/** The fields both engines must carry to the model in the same way. */
function reached(turns: readonly Turn[]) {
  return turns.map((turn) => ({
    question: turn.question,
    model: turn.model,
    route: turn.route,
    files: turn.files,
    context: turn.context,
    research: turn.research,
  }));
}

/** The reason a person reads. V2 also appends the code in brackets, which is the one extra. */
function reason(failure: string | undefined): string | undefined {
  return failure?.replace(/ \([A-Z]+(?:_[A-Z]+)+\)$/u, '');
}

function expectSame(old: Result, next: Result): void {
  expect(old.turns.map((turn) => turn.engine)).toEqual(old.turns.map(() => 'old'));
  expect(next.turns.map((turn) => turn.engine)).toEqual(next.turns.map(() => 'v2'));
  expect(old.turns.length).toBeGreaterThan(0);
  expect(reached(next.turns)).toEqual(reached(old.turns));
  expect(next.seen.answer).toBe(old.seen.answer);
  expect(reason(next.seen.failure)).toBe(reason(old.seen.failure));
}

async function compare(request: Request, options: PanelOptions = {}): Promise<[Result, Result]> {
  const old = await on(false, request, options);
  const next = await on(true, request, options);
  expectSame(old, next);
  return [old, next];
}

describe('panel chat: context, routing and outcome', () => {
  it.each(product(product(CONTEXTS, ROUTES), OUTCOMES))(
    'context and route %j ending %s',
    async ([context, route], script) => {
      const [old, next] = await compare({ context, route, script });
      if (script === 'ok') {
        expect(old.seen.answer).toContain(`context=${String(context !== 'none')}`);
        expect(next.turns[0]?.readOnly).toBe(true);
        // What a typed file, picture or connected app request needs from the server.
        expect(next.turns[0]?.chatTurn).toBe(true);
      } else {
        expect(old.seen.failure).toBeDefined();
      }
    },
  );
});

describe('attachments', () => {
  const sets = [['a.png'], ['a.png', 'b.pdf'], ['scan.jpg', 'notes.txt', 'data.csv']];
  it.each(product(product(CONTEXTS, sets), ['ok', 'fail', 'quota']))(
    'context and files %j ending %s',
    async ([context, files], script) => {
      const [old] = await compare({ context, files, script });
      expect(old.turns[0]?.files).toBe(files.map((name) => `file-${name}`).join(','));
    },
  );
});

describe('web research', () => {
  it.each(product(product(CONTEXTS, RESEARCH), ['ok', 'fail', 'plan']))(
    'context and research %j ending %s',
    async ([context, research], script) => {
      const [old] = await compare({ context, research, script });
      expect(old.turns[0]?.research).toBe(research);
    },
  );
});

describe('read-only commands (explain, review and similar)', () => {
  const kinds = ['explain', 'review', 'security', 'architecture'] as const;
  const run = async (newEngine: boolean, kind: string, context: ContextMode, script: string) => {
    user.newEngine = newEngine;
    backend.turns.length = 0;
    const subject = await panel(backend);
    await subject.service.runReadOnly(kind as never, context, content({ script }));
    const [seen] = subject.all();
    return { seen: seen ?? { streamed: '' }, turns: [...backend.turns] };
  };
  it.each(product(product(kinds, CONTEXTS), ['ok', 'fail', 'quota']))(
    'command and context %j ending %s',
    async ([kind, context], script) => {
      expectSame(await run(false, kind, context, script), await run(true, kind, context, script));
    },
  );
});

describe('continue: a second message in the same conversation', () => {
  const run = async (newEngine: boolean, context: ContextMode, route: RoutingMode) => {
    user.newEngine = newEngine;
    backend.turns.length = 0;
    const subject = await panel(backend, { routingMode: route });
    const first = promptInput({ context }, 'request-0001', 'Q1');
    await subject.service.send({ ...first, sessionId: 'session-shared' });
    const second = promptInput({ context }, 'request-0002', 'Q2');
    await subject.service.send({ ...second, sessionId: 'session-shared' });
    return { subject, turns: [...backend.turns] };
  };
  it.each(product(CONTEXTS, ROUTES))('context %s route %s', async (context, route) => {
    for (const newEngine of [false, true]) {
      const { subject, turns } = await run(newEngine, context, route);
      expect(turns.map((turn) => turn.question)).toEqual(['Q1', 'Q2']);
      expect(turns[1]?.threadId).toBe(turns[0]?.threadId);
      expect(subject.seen('request-0001').answer).toContain('q=Q1');
      expect(subject.seen('request-0002').answer).toContain('q=Q2');
    }
  });
});

describe('two chats at once', () => {
  const run = async (newEngine: boolean, context: ContextMode, scripts: [string, string]) => {
    user.newEngine = newEngine;
    backend.turns.length = 0;
    const subject = await panel(backend);
    await Promise.all(
      scripts.map((script, index) =>
        subject.service.send(
          promptInput(
            { context, script },
            `request-000${String(index + 1)}`,
            `Q${String(index + 1)}`,
          ),
        ),
      ),
    );
    return { subject, turns: [...backend.turns] };
  };
  const pairs: [string, string][] = [
    ['ok', 'ok'],
    ['ok', 'fail'],
    ['quota', 'ok'],
    ['fail', 'plan'],
  ];
  it.each(product(CONTEXTS, pairs))('context %s endings %j', async (context, scripts) => {
    const old = await run(false, context, scripts);
    const next = await run(true, context, scripts);
    for (const id of ['request-0001', 'request-0002']) {
      expect(next.subject.seen(id).answer).toBe(old.subject.seen(id).answer);
      expect(reason(next.subject.seen(id).failure)).toBe(reason(old.subject.seen(id).failure));
    }
    for (const { turns } of [old, next]) {
      expect(new Set(turns.map((turn) => turn.threadId)).size).toBe(2);
    }
  });
});

describe('stop', () => {
  const run = async (newEngine: boolean, context: ContextMode, route: RoutingMode) => {
    user.newEngine = newEngine;
    backend.turns.length = 0;
    backend.stops.length = 0;
    const subject = await panel(backend, { routingMode: route });
    const sending = subject.service.send(promptInput({ context, script: 'slow' }, 'request-0001'));
    await vi.waitFor(() => {
      expect(backend.turns).toHaveLength(1);
    });
    await new Promise((resolve) => setTimeout(resolve, 30));
    subject.scheduler.cancel('request-0001');
    await sending.catch(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 30));
    return { seen: subject.seen('request-0001'), stops: [...backend.stops] };
  };
  it.each(product(CONTEXTS, ROUTES))('context %s route %s', async (context, route) => {
    const old = await run(false, context, route);
    const next = await run(true, context, route);
    for (const result of [old, next]) {
      expect(result.seen.answer).toBeUndefined();
      expect(result.seen.failure).toBeUndefined();
    }
    // The new engine tells the server to stop the run, so a stopped run stops being billed.
    expect(next.stops).toEqual([expect.stringMatching(/\/runtime\/runs\/[^/]+\/cancel$/u)]);
  });
});

describe('an empty model reply (the one known difference in wording)', () => {
  it.each(product(CONTEXTS, ROUTES))('context %s route %s', async (context, route) => {
    const old = await on(false, { context, route, script: 'empty' });
    const next = await on(true, { context, route, script: 'empty' });
    expect(reached(next.turns)).toEqual(reached(old.turns));
    expect(old.seen.answer).toBe('The model returned an empty answer.');
    expect(next.seen.answer).toBe('The ClawAI run finished without producing an answer.');
  });
});

describe('a long request', () => {
  const sizes = [1_000, 9_000, 12_000, 40_000, 90_000];
  it.each(product(sizes, CONTEXTS))('%d characters with context %s', async (size, context) => {
    const [old, next] = await compare({ context, words: 'x'.repeat(size) });
    expect(next.turns[0]?.promptCharacters).toBeGreaterThan(size);
    expect(old.turns[0]?.promptCharacters).toBeGreaterThan(size);
  });

  it.each([12_000, 40_000])(
    'stays on the old engine at %d on a server without longPrompt',
    async (size) => {
      backend.startFields = { ...ALL_START_FIELDS, longPrompt: false };
      const next = await on(true, { words: 'x'.repeat(size) });
      expect(next.turns.map((turn) => turn.engine)).toEqual(['old']);
    },
  );

  it('stays on the old engine over the limit of both', async () => {
    const next = await on(true, { words: 'x'.repeat(100_001) });
    expect(next.turns.map((turn) => turn.engine)).toEqual(['old']);
  });
});

describe('a workspace with no read tool (untrusted)', () => {
  it.each(product(CONTEXTS, ['ok', 'fail', 'quota']))(
    'context %s ending %s runs with no tool at all',
    async (context, script) => {
      const [, next] = await compare({ context, script }, { readTools: false });
      expect(next.turns[0]?.toolNames).toEqual([]);
      expect(next.turns[0]?.readOnly).toBe(true);
    },
  );
});

describe('a server from before the start fields', () => {
  it.each(product(['file', 'selection', 'workspace'] as const, ROUTES))(
    'context %s route %s stays on the old engine',
    async (context, route) => {
      backend.startFields = undefined;
      const next = await on(true, { context, route });
      expect(next.turns.map((turn) => turn.engine)).toEqual(['old']);
      expect(next.seen.answer).toContain('context=true');
    },
  );
});

describe('one question, one answer (advisor, summary, hand-off, helper, panel question)', () => {
  const run = async (newEngine: boolean, script: string, route: RoutingMode, words: string) => {
    user.newEngine = newEngine;
    backend.turns.length = 0;
    const subject = await panel(backend);
    const { transport, stream } = runtimeParts(subject.client);
    const onRuntime = runtimeOneAnswer({
      enabled: () => user.newEngine,
      protocol: () => subject.protocol,
      transport,
      stream,
      epochs: () => ({ account: 0, workspace: 0, target: 0, policy: 0 }),
    });
    const seen: Seen = { streamed: '' };
    try {
      seen.answer = await streamedAnswer(
        subject.client,
        {
          threadId: 'thread-parity-9999',
          content: content({ script, words }),
          routingMode: route,
          ...(route === 'MANUAL_MODEL' ? { provider: 'anthropic', model: 'fake-claude' } : {}),
        },
        undefined,
        onRuntime,
      );
    } catch (error: unknown) {
      seen.failure = error instanceof Error ? error.message : String(error);
    }
    return { seen, turns: [...backend.turns] };
  };
  const words = ['Summarize this.', `Review this. ${'y'.repeat(40_000)}`];
  it.each(product(product(OUTCOMES, ROUTES), words))(
    'ending and route %j, request %#',
    async ([script, route], request) => {
      const old = await run(false, script, route, request);
      const next = await run(true, script, route, request);
      expectSame(old, next);
      expect(next.turns[0]?.toolNames).toEqual([]);
      // A helper call is not a person asking: it must never make a file or reach a connected app.
      expect(next.turns[0]?.chatTurn).toBe(false);
    },
  );

  it.each(ROUTES)('an empty reply is refused on both, route %s', async (route) => {
    const old = await run(false, 'empty', route, 'Summarize.');
    const next = await run(true, 'empty', route, 'Summarize.');
    expect(next.seen.failure).toBe(old.seen.failure);
    expect(next.seen.failure).toBe('The model returned an empty answer.');
  });
});

describe('@clawai in the editor chat', () => {
  const run = async (
    newEngine: boolean,
    context: ContextMode,
    route: RoutingMode,
    script: string,
  ) => {
    user.newEngine = newEngine;
    backend.turns.length = 0;
    const subject = await panel(backend, { routingMode: route });
    const selection = {
      routingMode: route,
      ...(route === 'MANUAL_MODEL' ? { provider: 'anthropic', model: 'fake-claude' } : {}),
    };
    const collected = {
      files: context === 'none' ? [] : [{ path: 'src/answer.ts', content: 'export {};\n' }],
      receipt: { excluded: [], included: [], totalBytes: 0, truncated: false },
    };
    const session = { isPlanMode: () => false, preparePrompt: (value: string) => value };
    const chat = new ChatService(subject.client);
    const seen: Seen = { streamed: '' };
    try {
      seen.answer =
        (await answerOnRuntime(
          {
            runtime: runtimeChatPort(
              { info: () => undefined, warn: () => undefined, error: () => undefined } as never,
              { execute: (input) => runStudio(subject.client, input) },
            ),
            state: {
              snapshot: {
                workspaceReadiness: undefined,
                runtime: {
                  protocolSelection: subject.protocol,
                  capabilityManifest: { targets: [{ capabilities: ['workspace.files'] }] },
                },
              },
            },
            chat,
          } as never,
          {
            content: content({ script }),
            collected,
            contextMode: context,
            requestId: 'request-0001',
            selection,
            session,
            signal: new AbortController().signal,
          },
          () => undefined,
        )) ??
        (
          await chat.send(
            {
              content: content({ script }),
              context: collected.files,
              contextReceipt: collected.receipt,
              ...selection,
            },
            () => undefined,
          )
        ).content;
    } catch (error: unknown) {
      seen.failure = error instanceof Error ? error.message : String(error);
    }
    return { seen, turns: [...backend.turns] };
  };
  it.each(product(product(CONTEXTS, ROUTES), ['ok', 'fail', 'quota']))(
    'context and route %j ending %s',
    async ([context, route], script) => {
      const old = await run(false, context, route, script);
      const next = await run(true, context, route, script);
      expectSame(old, next);
      expect(next.turns[0]?.chatTurn).toBe(true);
    },
  );
});

describe('the count', () => {
  it('ran several hundred cases', () => {
    expect(cases).toBeGreaterThan(300);
  });
});

describe('a chat question the server cannot treat as chat', () => {
  it('stays on the old engine, so a file or connected app request is not answered in text', async () => {
    backend.startFields = { ...ALL_START_FIELDS, chatTurn: false };
    const next = await on(true, { words: 'make me a PDF of this' });
    expect(next.turns.map((turn) => turn.engine)).toEqual(['old']);
  });
});
