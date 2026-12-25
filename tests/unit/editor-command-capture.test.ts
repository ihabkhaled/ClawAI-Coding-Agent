import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ warn: vi.fn() }));
vi.mock('vscode', () => ({
  l10n: { t: (message: string) => message },
  window: { showWarningMessage: mocks.warn },
}));
vi.mock('../../src/services/agent-coordinator-prompts', async (original) => ({
  ...(await original<object>()),
  promptQuestion: async () => 'what is this?',
  promptWorkflowRequest: async () => 'find bugs',
}));

import { AgentCoordinatorWorkflowActions } from '../../src/services/agent-coordinator-workflow-actions';
import { AgentRunService } from '../../src/services/agent-run-service';
import { PromptExecutionService } from '../../src/services/prompt-execution-service';
import { testRuntimeConfiguration } from '../helpers/runtime-configuration';

const NO_SELECTION = 'Select code before running this command.';
const collected = {
  files: [{ content: 'const a = 1;', path: 'src/a.ts' }],
  receipt: { excluded: [], included: ['src/a.ts'], totalBytes: 12, truncated: false },
};

/** The editor keeps the focus until a chat tab is opened, as in a real window. */
function harness(options: { selection?: boolean; olderServer?: boolean } = {}) {
  let editorFocused = true;
  const openChat = vi.fn(async () => {
    editorFocused = false;
    return 'session-1';
  });
  const collect = vi.fn(async () => {
    if (!editorFocused || options.selection === false) throw new Error(NO_SELECTION);
    return collected;
  });
  const chatSend = vi.fn(async (_request: unknown) => ({ content: 'ok' }));
  const session = { authorize: async () => true, isPlanMode: () => false, preparePrompt: String };
  const conversations = {
    prepare: vi.fn(async () => {
      editorFocused = false;
      return 'session-1';
    }),
    forgetRequest: vi.fn(),
    recordThread: vi.fn(),
    threadForRequest: async () => 'thread-1',
  };
  const generations = {
    enqueue: vi.fn(
      async (_id: string, _kind: string, _label: string, run: (s: AbortSignal) => Promise<void>) =>
        run(new AbortController().signal),
    ),
  };
  const captureAdmission = () => ({
    boundaryEpoch: 1,
    session: Promise.resolve(session),
    threadId: undefined,
    workspaceFolderKey: 'folder-1',
    externalOutputRoots: [],
  });
  const postCommandTurn = vi.fn();
  const executions = new PromptExecutionService({
    activateThread: vi.fn(),
    assertAdmission: vi.fn(),
    attachments: { acquire: async () => ({ accept: vi.fn(), fileIds: [], rollback: vi.fn() }) },
    backend: vi.fn(),
    captureAdmission,
    chat: { send: chatSend },
    collect,
    configuration: { read: testRuntimeConfiguration },
    conversations,
    generations,
    projectRules: async () => '',
    ...(options.olderServer === true
      ? { runtimeChat: { enabled: () => true, logger: { info: vi.fn() } } }
      : {}),
    state: {
      snapshot: {
        models: [],
        runtime: { protocolSelection: { mode: 'legacy-v1', reason: 'no-runtime' } },
      },
      update: vi.fn(),
    },
    view: () => ({
      postCommandTurn,
      postEvent: vi.fn(),
      postResult: vi.fn(),
      releaseRequest: vi.fn(),
    }),
  } as never);
  const workflows = {
    snapshot: vi.fn(async (input: object) => ({
      ...input,
      admission: captureAdmission(),
      modelLabel: 'Auto',
    })),
    prepare: conversations.prepare,
    execute: vi.fn(async () => undefined),
  };
  const actions = new AgentCoordinatorWorkflowActions(
    captureAdmission as never,
    openChat,
    (input) => executions.send(input),
    executions,
    workflows as never,
    generations as never,
  );
  return { actions, openChat, chatSend, collect, workflows, conversations, postCommandTurn };
}

const sent = { context: collected.files, contextReceipt: collected.receipt };

describe('editor commands read the editor before the chat takes the focus', () => {
  beforeEach(() => mocks.warn.mockReset());

  it.each(['selection', 'file'] as const)('ask about the %s sends it', async (mode) => {
    const h = harness();
    await h.actions.ask(mode);
    expect(h.chatSend.mock.calls[0]?.[0]).toMatchObject(sent);
  });

  it('review selected code sends the selection', async () => {
    const h = harness();
    await h.actions.runReadOnly('review', 'selection');
    expect(h.chatSend.mock.calls[0]?.[0]).toMatchObject(sent);
  });

  it('fix selected code hands the selection to the run', async () => {
    const h = harness();
    await h.actions.runEdit('fix', 'selection');
    expect(h.workflows.snapshot).toHaveBeenCalledWith(expect.objectContaining({ collected }));
  });

  it.each([
    ['ask', (h: ReturnType<typeof harness>) => h.actions.ask('selection')],
    ['review', (h: ReturnType<typeof harness>) => h.actions.runReadOnly('review', 'selection')],
    ['fix', (h: ReturnType<typeof harness>) => h.actions.runEdit('fix', 'selection')],
  ])('%s with nothing selected says so and opens no chat', async (_name, run) => {
    const h = harness({ selection: false });
    await run(h);
    expect(mocks.warn).toHaveBeenCalledWith(NO_SELECTION);
    expect(h.openChat).not.toHaveBeenCalled();
    expect(h.conversations.prepare).not.toHaveBeenCalled();
    expect(h.chatSend).not.toHaveBeenCalled();
  });

  it.each([
    ['ask', 'what is this?', (h: ReturnType<typeof harness>) => h.actions.ask('selection')],
    [
      'review',
      'find bugs',
      (h: ReturnType<typeof harness>) => h.actions.runReadOnly('review', 'selection'),
    ],
    ['fix', 'find bugs', (h: ReturnType<typeof harness>) => h.actions.runEdit('fix', 'selection')],
  ])('%s puts its turn in the chat, or the answer is shown nowhere', async (_name, text, run) => {
    const h = harness();
    await run(h);
    expect(h.postCommandTurn).toHaveBeenCalledWith(expect.any(String), text, expect.any(String));
  });

  it('opens one chat for a Fix that an older server leaves to the older engine', async () => {
    const h = harness({ olderServer: true });
    await h.actions.runEdit('fix', 'selection');
    expect(h.workflows.snapshot).toHaveBeenCalled();
    expect(h.conversations.prepare).toHaveBeenCalledTimes(1);
  });

  it('leaves a workspace question to be collected when it runs', async () => {
    const h = harness();
    await h.actions.ask('workspace').catch(() => undefined);
    expect(h.openChat).toHaveBeenCalled();
    expect(h.openChat.mock.invocationCallOrder[0]).toBeLessThan(
      h.collect.mock.invocationCallOrder[0] ?? 0,
    );
  });
});

describe('the older edit run', () => {
  it('uses what was read from the editor instead of reading it again', async () => {
    const collect = vi.fn(async () => {
      throw new Error(NO_SELECTION);
    });
    const service = new AgentRunService(
      {
        resolve: () => 'selection',
        collect,
        projectRules: async () => '',
      } as never,
      { authorize: async () => true, isPlanMode: () => true, preparePrompt: String },
      { send: async () => ({ content: 'A plan' }) } as never,
      {} as never,
    );

    const result = await service.run(
      {
        collected: collected as never,
        configuration: testRuntimeConfiguration(),
        content: 'Fix the selected function so that it halves the value',
        contextMode: 'selection',
        selection: { routingMode: 'AUTO' },
        signal: new AbortController().signal,
      },
      { onEvent: vi.fn(), onPhase: vi.fn(), onThread: vi.fn() },
    );

    expect(collect).not.toHaveBeenCalled();
    expect(result.context).toEqual(collected);
  });
});
