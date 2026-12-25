import { describe, expect, it, vi } from 'vitest';

import { webText } from '../../src/core/web-text';
import { SubAgentToolExecutor } from '../../src/infrastructure/sub-agent-tool-executor';
import { carriesOutsideText } from '../../src/sdk/outside-text';
import { RuntimeEventStreamService } from '../../src/services/runtime-event-stream-service';
import {
  RuntimeSubAgentExecutor,
  type RuntimeSubAgentDependencies,
} from '../../src/services/runtime-sub-agent-executor';
import { answerCollector, parentRoute } from '../../src/services/sub-agent-handover';
import { subAgentEpochs, subAgentTask } from '../helpers/sub-agent';

import type { BackendClient } from '../../src/backend/backend-client';
import type { SubAgentOutcome } from '../../src/core/multi-agent-dag';
import type { ToolInvocation } from '../../src/core/runtime/runtime-tool-contracts';
import type { BackendRuntimeTransport } from '../../src/infrastructure/backend-runtime-transport';
import type { SubAgentCoordinatorService } from '../../src/services/sub-agent-coordinator-service';

type Step = readonly [type: string, payload: Record<string, unknown>];

const delta = (text: string): Step => ['model.delta', { text, turnId: 'turn:child-0001' }];
const completed: Step = ['run.completed', {}];
const failed: Step = ['run.failed', { reason: { code: 'PROVIDER_BUSY', message: 'busy' } }];

function frames(runId: string, steps: readonly Step[]): string {
  return steps
    .map(
      ([type, payload], index) =>
        `data: ${JSON.stringify({
          schemaVersion: '2.0',
          eventId: `event:handover-${String(index + 1)}`,
          runId,
          sequence: index + 1,
          timestamp: '2026-08-02T12:00:00.000Z',
          type,
          visibility: 'user',
          sensitivity: 'workspace',
          epochs: subAgentEpochs,
          payload,
        })}\n\n`,
    )
    .join('');
}

/** The real follow loop and nested run service; only the backend is faked. */
function harness(
  steps: (runId: string) => readonly Step[],
  extra: Partial<RuntimeSubAgentDependencies> = {},
) {
  const threads: Record<string, unknown>[] = [];
  const starts: Record<string, unknown>[] = [];
  const transport = {
    cancel: async () => undefined,
    openStream: async (runId: string) => new Response(frames(runId, steps(runId))),
    release: async () => undefined,
    start: async (input: Record<string, unknown>) => {
      starts.push(input);
      return { runId: input.runId };
    },
    steer: async () => undefined,
    submitResult: async () => undefined,
  } as unknown as BackendRuntimeTransport;
  const service = new RuntimeSubAgentExecutor({
    fileAgents: async () => ({ unreadable: false, agents: [], problems: [] }),
    backend: () =>
      ({
        createThread: async (input: Record<string, unknown>) => {
          threads.push(input);
          return { id: `thread:child-${String(threads.length)}` };
        },
      }) as unknown as BackendClient,
    currentEpochs: () => subAgentEpochs,
    definitions: () => [
      {
        schemaVersion: '2.0',
        name: 'workspace.files',
        version: '1.0.0',
        description: 'Files in the workspace.',
        operations: ['read'],
        riskClasses: ['inspect'],
        targetIds: ['target:workspace-root'],
        inputSchema: { type: 'object', additionalProperties: false, properties: {} },
      },
    ],
    executor: { execute: vi.fn() },
    policy: { evaluate: vi.fn() },
    stream: new RuntimeEventStreamService(transport),
    transport,
    subAgentPresets: async () => [],
    parentContext: () => ({ goal: '', decisions: [], findings: [] }) as never,
    board: { read: () => ({ notes: [], sequence: 0 }), write: () => undefined },
    mailbox: {
      read: () => ({ addresses: [], messages: [], nextSequence: 1, sent: {} }),
      write: () => undefined,
    },
    routerMode: { taken: () => true, refusal: () => 'refused', unknown: () => 'unknown' },
    ...extra,
  });
  const run = (taskId = 'inspect-code', task = subAgentTask(taskId, [], [], 'explorer')) =>
    service.execute(task, () => [], new AbortController().signal);
  return { run, service, threads, starts };
}

const named = () => {
  const task = subAgentTask('inspect-code', [], [], 'explorer');
  return {
    ...task,
    modelPolicy: {
      ...task.modelPolicy,
      allowedProviders: ['OPENAI'],
      allowedModels: ['gpt-4.1'],
    },
  };
};

describe('the model a sub-agent runs on', () => {
  const picked = { routingMode: 'MANUAL_MODEL', provider: 'OLLAMA', model: 'small:free' } as const;

  it('is the picked one, whatever the task names, on every launch', async () => {
    const { run, threads, starts } = harness(() => [completed], { parentRoute: () => picked });

    await run('first', named());
    await run('follow-up', { ...named(), taskId: 'follow-up' });

    expect(starts).toHaveLength(2);
    for (const start of starts) {
      expect(start).toMatchObject({ provider: picked.provider, model: picked.model });
    }
    for (const thread of threads) {
      expect(thread).toMatchObject({
        routingMode: 'MANUAL_MODEL',
        preferredProvider: picked.provider,
        preferredModel: picked.model,
      });
    }
  });

  it.each(['AUTO', 'COST_SAVER'] as const)(
    'stays on %s when no model was picked, whatever the task names',
    async (routingMode) => {
      const { run, threads, starts } = harness(() => [completed], {
        parentRoute: () => ({ routingMode, provider: 'AUTO', model: 'AUTO' }),
      });

      await run('inspect-code', named());

      expect(starts[0]).toMatchObject({ provider: 'AUTO', model: 'AUTO' });
      expect(threads[0]).toMatchObject({ routingMode });
      expect(threads[0]).not.toHaveProperty('preferredModel');
    },
  );

  it.each([
    ['the running request', { provider: 'OLLAMA', model: 'small:free' }, 'AUTO', picked],
    [
      'the router mode of a running request, not the composer',
      { carriers: { routingMode: 'COST_SAVER' } },
      'LOW_LATENCY',
      { routingMode: 'COST_SAVER', provider: 'AUTO', model: 'AUTO' },
    ],
    [
      'a running request with no router mode',
      {},
      'LOCAL_ONLY',
      { routingMode: 'AUTO', provider: 'AUTO', model: 'AUTO' },
    ],
    [
      'the composer mode when nothing runs',
      undefined,
      'LOCAL_ONLY',
      { routingMode: 'LOCAL_ONLY', provider: 'AUTO', model: 'AUTO' },
    ],
    ['the composer when nothing runs', undefined, 'MANUAL_MODEL', picked],
  ] as const)('is read from %s', (_name, running, routingMode, expected) => {
    const models = [{ key: 'key', provider: 'OLLAMA', model: 'small:free' }] as never;

    expect(parentRoute(running, { routingMode, selectedModel: 'key', models })).toEqual(expected);
  });
});

describe('a router mode and a sub-agent', () => {
  const route = (routingMode: 'LOCAL_ONLY' | 'PRIVACY_FIRST' | 'AUTO') => () => ({
    routingMode,
    provider: 'AUTO',
    model: 'AUTO',
  });

  it.each(['LOCAL_ONLY', 'PRIVACY_FIRST'] as const)(
    'sends %s with the run start, which is where the server reads it',
    async (routingMode) => {
      const { run, starts } = harness(() => [completed], { parentRoute: route(routingMode) });

      await run();

      expect(starts[0]).toMatchObject({ carriers: { routingMode } });
    },
  );

  it('sends it beside the research fields', async () => {
    const { run, starts } = harness(() => [completed], {
      parentRoute: route('LOCAL_ONLY'),
      parentResearch: () => ({ researchMode: 'SEARCH' }),
    });

    await run();

    expect(starts[0]?.carriers).toEqual({ researchMode: 'SEARCH', routingMode: 'LOCAL_ONLY' });
  });

  it('adds nothing for automatic routing', async () => {
    const { run, starts } = harness(() => [completed], { parentRoute: route('AUTO') });

    await run();

    expect(starts[0]).not.toHaveProperty('carriers');
  });

  it.each([
    [
      'cannot take it',
      {
        routerMode: {
          taken: () => false,
          refusal: () => 'No router mode here',
          unknown: () => 'unknown',
        },
      },
    ],
    ['was never asked', { routerMode: undefined }],
  ])('starts no child on a server that %s', async (_name, extra) => {
    const { run, threads, starts } = harness(() => [completed], {
      parentRoute: route('LOCAL_ONLY'),
      ...(extra as Partial<RuntimeSubAgentDependencies>),
    });

    const outcome = await run();

    expect(outcome.status).toBe('blocked');
    expect(outcome.blocker).toMatch(/router mode|routing mode/iu);
    expect([...threads, ...starts]).toEqual([]);
  });

  it('runs on a route the host pinned, over the parent route', async () => {
    const { starts, service } = harness(() => [completed], { parentRoute: route('AUTO') });

    await service.execute(
      subAgentTask('inspect-code', [], [], 'explorer'),
      () => [],
      new AbortController().signal,
      { routingMode: 'MANUAL_MODEL', provider: 'GEMINI', model: 'shown' },
    );

    expect(starts[0]).toMatchObject({ provider: 'GEMINI', model: 'shown' });
  });
});

describe('a resumed run whose route is not known', () => {
  const resumed = (routingMode: 'AUTO' | 'LOCAL_ONLY' | 'PRIVACY_FIRST' | 'MANUAL_MODEL') =>
    parentRoute({ routeUnknown: true }, { routingMode, selectedModel: '', models: [] });

  it('takes local models only from the composer, which nothing is stricter than', () => {
    expect(resumed('LOCAL_ONLY')).toEqual({
      routingMode: 'LOCAL_ONLY',
      provider: 'AUTO',
      model: 'AUTO',
    });
  });

  it.each(['AUTO', 'PRIVACY_FIRST', 'MANUAL_MODEL'] as const)(
    'starts no child while the composer shows %s',
    async (routingMode) => {
      const { run, threads, starts } = harness(() => [completed], {
        parentRoute: () => resumed(routingMode),
        routerMode: { taken: () => true, refusal: () => 'refused', unknown: () => 'mode unknown' },
      });

      const outcome = await run();

      expect(outcome).toMatchObject({ status: 'blocked', blocker: 'mode unknown' });
      expect([...threads, ...starts]).toEqual([]);
    },
  );
});

describe('the answer a sub-agent gives its parent', () => {
  it('joins the pieces of what the child said', async () => {
    const { run } = harness(() => [
      delta('I will look. '),
      ['tool.progress', {}],
      delta('The port '),
      delta('is 4006.'),
      completed,
    ]);

    const outcome = await run();

    expect(outcome.answer).toBe('I will look. The port is 4006.');
    expect(outcome.answerPartial).toBeUndefined();
    expect(outcome.outsideText).toBeUndefined();
  });

  it('keeps each of several children apart', async () => {
    const answers = ['alpha', 'beta', 'gamma'];
    const outcomes = await Promise.all(
      answers.map((text, index) =>
        harness(() => [delta(text), completed]).run(`child-${String(index)}`),
      ),
    );

    expect(outcomes.map((outcome) => outcome.answer)).toEqual(answers);
  });

  it.each([
    ['failed', failed],
    ['cancelled', ['run.cancelled', {}] as Step],
  ])('marks the text of a %s child as partial', async (status, ending) => {
    const { run } = harness(() => [delta('Half of it'), ending]);

    const outcome = await run();

    expect(outcome).toMatchObject({ status, answer: 'Half of it', answerPartial: true });
  });

  it('flags an answer of a run that read outside text', async () => {
    const { run } = harness((runId) => {
      webText.mark(runId);
      return [delta('The page says hello.'), completed];
    });

    expect((await run()).outsideText).toBe(true);
  });
});

describe('the words kept as the answer', () => {
  it('are those after the last tool call, unless the run stopped before new ones', () => {
    const answer = answerCollector();
    const say = (text: string) => {
      answer.take({ type: 'model.delta', payload: { text } });
    };

    say('I will look. ');
    answer.take({ type: 'tool.requested', payload: {} });
    expect(answer.text()).toBe('I will look. ');
    say('The port ');
    say('is 4006.');
    expect(answer.text()).toBe('The port is 4006.');
  });
});

describe('what the parent run is handed', () => {
  const outcome = (taskId: string, answer: string, extra = {}): SubAgentOutcome => ({
    taskId,
    status: 'succeeded',
    changedPaths: [],
    tokens: 0,
    toolCalls: 0,
    artifacts: [],
    findings: [],
    answer,
    ...extra,
  });
  const handed = async (outcomes: readonly SubAgentOutcome[], resultBytes: number) => {
    const executor = new SubAgentToolExecutor(
      { run: async () => outcomes } as unknown as SubAgentCoordinatorService,
      () => resultBytes,
    );
    const output = await executor.execute({
      toolName: 'runtime.agents',
      operation: 'run',
      arguments: {},
    } as unknown as ToolInvocation);
    return output.structured?.outcomes as SubAgentOutcome[];
  };

  it('leaves short answers whole', async () => {
    const result = await handed([outcome('a', 'short'), outcome('b', 'also short')], 131_072);

    expect(result.map((entry) => entry.answer)).toEqual(['short', 'also short']);
    expect(result.some((entry) => entry.answerCut === true)).toBe(false);
  });

  it('cuts long answers to fit the result limit and says so', async () => {
    const long = 'é"\n'.repeat(100_000);
    const result = await handed([outcome('a', long), outcome('b', long)], 131_072);

    for (const entry of result) {
      expect(entry.answerCut).toBe(true);
      expect(entry.answer).toContain('[ClawAI cut this answer here');
      expect(entry.answer?.startsWith('é"\n')).toBe(true);
    }
    expect(Buffer.byteLength(JSON.stringify(result))).toBeLessThan(131_072 / 2);
  });

  it('gives a long answer the room short ones leave', async () => {
    const result = await handed([outcome('a', 'ok'), outcome('b', 'x'.repeat(20_000))], 131_072);

    expect(result[1]?.answer).toHaveLength(20_000);
  });

  it('counts as outside text for the parent when a child read it', () => {
    const call = { toolName: 'runtime.agents', operation: 'run', arguments: {} };

    expect(carriesOutsideText(call, { outcomes: [outcome('a', 'x', { outsideText: true })] })).toBe(
      true,
    );
    expect(carriesOutsideText(call, { outcomes: [outcome('a', 'x')] })).toBe(false);
    expect(carriesOutsideText(call)).toBe(false);
  });
});
