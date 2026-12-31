import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterAll, describe, expect, it, vi } from 'vitest';

import { EMPTY_MAILBOX } from '../../src/core/agent-mailbox';
import { EMPTY_ANSWER_MESSAGE } from '../../src/core/empty-answer.constants';
import { runWithContinuations } from '../../src/sdk/auto-continue';
import { createAgent } from '../../src/sdk/create-agent';
import { RuntimeEventStreamService } from '../../src/services/runtime-event-stream-service';
import { RuntimeSubAgentExecutor } from '../../src/services/runtime-sub-agent-executor';
import { subAgentEpochs, subAgentTask } from '../helpers/sub-agent';
import { cleanTeamFixtures, must, runTeam } from '../helpers/team-fixture';

import type { HeadlessStreamEvent } from '../../src/headless/headless-session.types';
import type { RuntimeTransportPort } from '../../src/sdk/agent-sdk.types';
import type { AgentResult } from '../../src/sdk/create-agent.types';

const workspace = mkdtempSync(path.join(tmpdir(), 'claw-empty-answer-'));
vi.stubEnv('CLAW_STATE_DIR', workspace);

afterAll(() => {
  cleanTeamFixtures();
  rmSync(workspace, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

function sdkRun(events: readonly HeadlessStreamEvent[]) {
  const transport: RuntimeTransportPort = {
    signIn: async () => Promise.resolve('t'),
    createThread: async () => Promise.resolve('thread-1'),
    startRun: async () => Promise.resolve({ runId: 'run-1', generation: 'gen-1' }),
    submitResult: async () => Promise.resolve({}),
    events: async function* stream() {
      for (const event of events) yield await Promise.resolve(event);
    },
  };
  return createAgent({ auth: { token: 't' }, workspaceRoot: workspace, transport }).run('do it');
}

async function subAgentRun(events: readonly { type: string; payload: object }[]) {
  const frames = (runId: string): string =>
    events
      .map(
        (event, index) =>
          `data: ${JSON.stringify({ schemaVersion: '2.0', eventId: `event:backend-${String(index)}`, runId, sequence: index + 1, timestamp: '2026-12-31T00:00:00.000Z', type: event.type, visibility: 'user', sensitivity: 'workspace', epochs: subAgentEpochs, payload: event.payload })}\n\n`,
      )
      .join('');
  const transport = {
    cancel: async () => undefined,
    release: async () => undefined,
    steer: async () => undefined,
    submitResult: async () => undefined,
    start: async (input: { runId: string }) => ({ runId: input.runId }),
    openStream: async (id: string) => new Response(frames(id)),
  } as never;
  const service = new RuntimeSubAgentExecutor({
    fileAgents: async () => ({ unreadable: false, agents: [], problems: [] }),
    backend: () => ({ createThread: async () => ({ id: 'thread-1' }) }) as never,
    currentEpochs: () => subAgentEpochs,
    definitions: () =>
      [
        {
          schemaVersion: '2.0',
          name: 'workspace.files',
          version: '1.0.0',
          description: 'files',
          operations: ['read'],
          riskClasses: ['inspect'],
          targetIds: ['target:workspace-root'],
          inputSchema: { type: 'object', additionalProperties: false, properties: {} },
        },
      ] as never,
    executor: { execute: async () => ({ structured: {} }) },
    policy: { evaluate: async () => ({ decision: 'allow', code: 'OK', message: 'ok' }) } as never,
    stream: new RuntimeEventStreamService(transport),
    transport,
    subAgentPresets: async () => [],
    parentContext: () => ({ goal: '', decisions: [], findings: [] }) as never,
    board: { read: () => ({ notes: [], sequence: 0 }), write: () => undefined },
    mailbox: {
      read: () => EMPTY_MAILBOX,
      write: () => undefined,
    },
  });
  return service.execute(
    subAgentTask('t1', [], [], 'explorer'),
    () => [],
    new AbortController().signal,
  );
}

const SILENT: AgentResult = {
  outcome: 'completed',
  exitCode: 0,
  toolCalls: 0,
  deniedCalls: 0,
  text: '',
};

describe('a run that returns nothing is not a success', () => {
  it.each<[string, readonly HeadlessStreamEvent[]]>([
    ['no text at all', [{ type: 'run.completed' }]],
    [
      'only blank text',
      [{ type: 'model.delta', payload: { text: '  \n' } }, { type: 'run.completed' }],
    ],
  ])('fails an SDK run with %s', async (_name, events) => {
    await expect(sdkRun(events)).resolves.toMatchObject({
      outcome: 'failed',
      exitCode: 1,
      error: EMPTY_ANSWER_MESSAGE,
    });
  });

  it('keeps an SDK run that answered', async () => {
    await expect(
      sdkRun([{ type: 'model.delta', payload: { text: 'done' } }, { type: 'run.completed' }]),
    ).resolves.toMatchObject({ outcome: 'completed', exitCode: 0 });
  });

  it('keeps earlier work when only a continuation is silent', async () => {
    const answers = [{ text: 'half done', budgetExhausted: true as const }, { text: '' }];
    const result = await runWithContinuations({
      prompt: 'p',
      options: { autoContinue: 1 },
      hasThread: () => true,
      runOne: async () => {
        const next = answers.shift() ?? { text: '' };
        return Promise.resolve(
          next.text === ''
            ? { ...SILENT, outcome: 'failed', exitCode: 1, error: EMPTY_ANSWER_MESSAGE }
            : { ...SILENT, outcome: 'exhausted', exitCode: 5, ...next },
        );
      },
    });

    expect(result).toMatchObject({ outcome: 'completed', exitCode: 0, text: 'half done\n' });
    expect(result.error).toBeUndefined();
  });

  it('fails a sub-agent that hands back nothing', async () => {
    await expect(subAgentRun([{ type: 'run.completed', payload: {} }])).resolves.toMatchObject({
      status: 'failed',
      blocker: EMPTY_ANSWER_MESSAGE,
    });
  });

  it('fails a team child that says nothing', async () => {
    let seen = '';
    await runTeam({
      lead: async (api) => {
        await api.call('agent.team', 'spawn', { name: 'mute', task: 'look' });
        seen = JSON.stringify(must(await api.call('agent.team', 'wait', { timeoutMs: 20_000 })));
        api.say('done');
      },
      children: { mute: async () => undefined },
    });
    expect(seen).toContain('"state":"failed"');
    expect(seen).toContain(EMPTY_ANSWER_MESSAGE);
  });
});
