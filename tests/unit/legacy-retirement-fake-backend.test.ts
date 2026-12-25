import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({
  l10n: { t: (message: string) => message },
  workspace: {
    getConfiguration: () => ({ inspect: () => ({ globalValue: true }) }),
  },
}));

import { BackendClient } from '../../src/backend/backend-client';
import { BackendRuntimeTransport } from '../../src/infrastructure/backend-runtime-transport';
import { PromptExecutionService } from '../../src/services/prompt-execution-service';
import { runtimeChatPort } from '../../src/services/runtime-chat';
import { RuntimeProtocolService } from '../../src/services/runtime-protocol-service';
import { executeRuntimeStudio } from '../../src/services/runtime-studio-execution';
import { testRuntimeConfiguration } from '../helpers/runtime-configuration';
import { FAKE_ACCESS_TOKEN, startFakeBackend } from '../vscode-e2e/fake-backend';

import type { RoutingMode } from '../../src/core/configuration';
import type { ContextMode } from '../../src/core/context-mode';
import type { RuntimeStudioInput } from '../../src/services/runtime-studio.types';
import type { FakeBackend } from '../vscode-e2e/fake-backend';

/*
 * Rows 1, 2, 5 and 7 of docs/plans/2026-11-29-legacy-chat-retirement-checklist.md,
 * over a real socket to the repository's fake backend: the real client negotiates,
 * the real chat path chooses the engine and the real run start goes on the wire.
 * The model, the editor and the collected files are fakes.
 */

const FILE = { path: 'src/answer.ts', content: 'export const answer = 42;\n' };

let fake: FakeBackend;

beforeEach(async () => {
  fake = await startFakeBackend();
});
afterEach(async () => {
  await fake.close();
});

function client(): BackendClient {
  return new BackendClient({
    backendUrl: fake.url,
    timeoutMs: 10_000,
    sessionVault: {
      loadBound: async () => ({
        sessionId: 'session-fake',
        tokens: { accessToken: FAKE_ACCESS_TOKEN, refreshToken: 'fake-refresh' },
      }),
    } as never,
  });
}

async function runStudio(
  input: RuntimeStudioInput,
  transport: BackendRuntimeTransport,
): Promise<void> {
  await executeRuntimeStudio({
    input,
    manifest: { capabilities: [] },
    epochs: { account: 1, workspace: 1, target: 1, policy: 1 },
    router: { definitions: () => [] },
    definitions: [readTool],
    policy: {},
    transport,
    stream: { follow: async () => undefined },
    observability: { emit: () => undefined, emitUsage: () => undefined },
    journals: { save: async () => undefined },
    flagship: { steerIfActive: () => undefined },
    state: { applyRuntimeEvent: () => undefined },
    configuration: () => testRuntimeConfiguration(),
    targetRouter: () => ({}),
    fingerprint: async () => fingerprint,
    hash: () => `sha256:${'a'.repeat(64)}`,
    setActive: () => undefined,
    releaseApprovals: () => undefined,
  } as never);
}

async function panel(routingMode: RoutingMode = 'AUTO', old: () => void = () => undefined) {
  const backend = client();
  const protocol = await new RuntimeProtocolService(() => backend).negotiate();
  const transport = new BackendRuntimeTransport(() => backend, {
    load: async () => undefined,
    save: async () => undefined,
    delete: async () => undefined,
  });
  const execute = (input: RuntimeStudioInput): Promise<void> => runStudio(input, transport);
  const olderSend = vi.fn(async () => ({ content: 'older engine' }));
  const session = { isPlanMode: () => false, preparePrompt: (content: string) => content };
  const service = new PromptExecutionService({
    activateThread: vi.fn(),
    assertAdmission: vi.fn(),
    attachments: {
      acquire: vi.fn(async () => ({ accept: vi.fn(), rollback: vi.fn(), fileIds: [] })),
    },
    backend: () => backend,
    captureAdmission: () => ({ session: Promise.resolve(session), threadId: 'thread-fake-0001' }),
    chat: { send: olderSend, createThread: vi.fn(async () => 'thread-fake-0001') },
    collect: vi.fn(async () => ({
      files: [FILE],
      receipt: { excluded: [], included: [], totalBytes: 0, truncated: false },
    })),
    configuration: { read: () => ({ ...testRuntimeConfiguration(), routingMode }) },
    conversations: {
      forgetRequest: vi.fn(),
      prepare: vi.fn(async () => 'session-1'),
      recordThread: vi.fn(),
      threadForRequest: vi.fn(async () => 'thread-fake-0001'),
    },
    generations: {
      enqueue: async (
        _id: string,
        _kind: string,
        _prompt: string,
        action: (signal: AbortSignal) => Promise<void>,
      ) => action(new AbortController().signal),
    },
    projectRules: async () => '',
    runtimeChat: runtimeChatPort(
      { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never,
      { execute },
      old,
    ),
    state: {
      snapshot: {
        models: [],
        workspaceReadiness: undefined,
        runtime: {
          protocolSelection: protocol,
          capabilityManifest: { targets: [{ capabilities: ['workspace.files'] }] },
        },
      },
      update: vi.fn(),
    },
    view: () => ({
      postCommandTurn: vi.fn(),
      postEvent: vi.fn(),
      postResult: vi.fn(),
      releaseRequest: vi.fn(),
    }),
  } as never);
  return { service, olderSend };
}

const readTool = {
  schemaVersion: '2.0',
  name: 'workspace.files',
  version: '2.0.0',
  description: 'Read files.',
  operations: ['read'],
  // As the real file tool declares it: its operations are narrowed, its classes are not.
  riskClasses: ['inspect', 'workspace-write', 'external-write', 'destructive'],
  targetIds: ['target:workspace'],
  inputSchema: { type: 'object', additionalProperties: false, properties: {} },
};
const digestText = `sha256:${'b'.repeat(64)}`;
const fingerprint = {
  account: digestText,
  workspace: digestText,
  target: digestText,
  policy: digestText,
  files: digestText,
  gitHead: digestText,
};

function starts(): Record<string, unknown>[] {
  return fake.requests
    .filter((request) => request.path === '/chat-messages/runtime/runs')
    .map((request) => request.body as Record<string, unknown>);
}

const send = (contextMode: ContextMode) => ({
  content: 'What does this export?',
  contextMode,
  requestId: 'request-0001',
});

describe('the new engine over the fake backend', () => {
  it.each(['file', 'selection', 'workspace'] as const)(
    'carries the chosen context %s beside the request (rows 1 and 2)',
    async (contextMode) => {
      const subject = await panel();
      await subject.service.send(send(contextMode));

      expect(subject.olderSend).not.toHaveBeenCalled();
      const [start] = starts();
      expect(start?.workspaceContext).toContain('<workspace-file path="src/answer.ts">');
      expect(start?.workspaceContext).toContain(FILE.content);
      expect(start?.prompt).not.toContain(FILE.content);
      expect(start?.readOnly).toBe(true);
      expect(start?.clientIntent).toBe('What does this export?');
      expect(start).not.toHaveProperty('researchMode');
      // The server refuses a call unless every class its tool declares is a read.
      expect(start?.toolDefinitions).toEqual([
        expect.objectContaining({ name: 'workspace.files', riskClasses: ['inspect'] }),
      ]);
    },
  );

  it('runs a read-only workflow command with its context (row 5)', async () => {
    const subject = await panel();
    await subject.service.runReadOnly('review', 'selection', 'Review this');

    expect(subject.olderSend).not.toHaveBeenCalled();
    expect(starts()[0]?.workspaceContext).toContain(FILE.content);
    expect(starts()[0]?.readOnly).toBe(true);
  });

  it('carries a router mode with the AUTO sentinel (row 1)', async () => {
    const subject = await panel('COST_SAVER');
    await subject.service.send(send('none'));

    expect(subject.olderSend).not.toHaveBeenCalled();
    expect(starts()[0]).toMatchObject({
      routingMode: 'COST_SAVER',
      provider: 'AUTO',
      model: 'AUTO',
    });
  });

  it('keeps web research on the older engine: the server stores the mode and searches nothing (row 3)', async () => {
    const subject = await panel();
    await subject.service.send({ ...send('none'), researchMode: 'SEARCH' });

    expect(subject.olderSend).toHaveBeenCalledOnce();
    expect(starts()).toHaveLength(0);
  });

  it('sends research to a server that runs it (row 3)', async () => {
    fake.state.researchRuns = true;
    const subject = await panel();
    await subject.service.send({ ...send('none'), researchMode: 'SEARCH' });

    expect(subject.olderSend).not.toHaveBeenCalled();
    expect(starts()[0]?.researchMode).toBe('SEARCH');
  });

  it('keeps every question on the older engine where the server names no start fields (row 7)', async () => {
    fake.state.startFields = false;
    const subject = await panel();
    await subject.service.send(send('selection'));
    await subject.service.send(send('none'));

    // It cannot give a question what chat gives (files, apps, media), so it is never answered in text there.
    expect(subject.olderSend).toHaveBeenCalledTimes(2);
    expect(starts()).toHaveLength(0);
  });

  it('runs an edit command as a run that may write, with its context (row 4)', async () => {
    const subject = await panel();

    await expect(subject.service.runEdit('fix', 'selection', 'Fix the answer')).resolves.toBe(true);

    expect(subject.olderSend).not.toHaveBeenCalled();
    const [start] = starts();
    expect(start?.workspaceContext).toContain(FILE.content);
    expect(start?.prompt).toContain('Make the changes with the file tools.');
    expect(start).not.toHaveProperty('readOnly');
    expect(start?.toolDefinitions).toEqual([
      expect.objectContaining({ riskClasses: readTool.riskClasses }),
    ]);
  });

  it('leaves an edit command to the older engine on a server that is too old, and says so once', async () => {
    fake.state.startFields = false;
    const old = vi.fn();
    const subject = await panel('AUTO', old);

    await expect(subject.service.runEdit('fix', 'selection', 'Fix it')).resolves.toBe(false);
    await subject.service.send(send('selection'));

    expect(starts()).toHaveLength(0);
    expect(old).toHaveBeenCalledOnce();
  });

  it('drops the router mode once a fallback model is the chosen one', async () => {
    const backend = client();
    const transport = new BackendRuntimeTransport(() => backend, {
      load: async () => undefined,
      save: async () => undefined,
      delete: async () => undefined,
    });
    await runStudio(
      {
        prompt: 'What does this export?',
        threadId: 'thread-fake-0001',
        requestId: 'request-0002',
        provider: 'anthropic',
        model: 'fake-claude',
        carriers: { routingMode: 'COST_SAVER', readOnly: true },
        signal: new AbortController().signal,
        onEvent: () => undefined,
      },
      transport,
    );

    expect(starts()[0]).not.toHaveProperty('routingMode');
    expect(starts()[0]?.readOnly).toBe(true);
  });
});
