import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  commands: new Map<string, () => Promise<void>>(),
  info: vi.fn(async (_message: string) => undefined),
  warning: vi.fn(async (_message: string) => undefined),
  workspace: { isTrusted: true },
}));

vi.mock('vscode', () => ({
  commands: {
    registerCommand: (id: string, handler: () => Promise<void>) => {
      mocks.commands.set(id, handler);
      return { dispose: () => undefined };
    },
  },
  env: { language: 'en' },
  l10n: {
    t: (message: string, ...values: string[]) =>
      message.replaceAll(/\{(\d)\}/gu, (_match, index: string) => values[Number(index)] ?? ''),
  },
  window: { showInformationMessage: mocks.info, showWarningMessage: mocks.warning },
  workspace: mocks.workspace,
}));

import { registerGoalMode } from '../../src/services/features/goal-mode-feature';
import { GOAL_MODE_ACTIVE_KEY } from '../../src/services/goal-mode.constants';

import type { ChatExtraHandler } from '../../src/webview/chat-extras.types';

const start = {
  type: 'goalModeStart',
  statement: 'Fix login',
  checks: [{ kind: 'person', text: 'It works' }],
  maxTurns: 3,
  maxMinutes: 5,
  maxSpendUsd: 1,
  threadId: 'thread-1',
};

function harness(options: { mode?: string; permissionMode?: string; stored?: boolean } = {}) {
  const stored = new Map<string, unknown>();
  if (options.stored === true) stored.set(GOAL_MODE_ACTIVE_KEY, true);
  const boundary = new AbortController();
  const posted: Record<string, unknown>[] = [];
  const replies: Record<string, unknown>[] = [];
  const snapshot = {
    generationQueue: { active: [], capacity: 2, pending: [] },
    lastError: undefined,
    models: [],
    runtime: {
      protocolSelection: { mode: options.mode ?? 'runtime-v2' },
      runOrder: [] as string[],
      runs: {} as Record<string, { status: string }>,
    },
  };
  let settle: () => void = () => undefined;
  const runAgent = vi.fn(
    (_input: { requestId: string; content: string }) =>
      new Promise<void>((resolve) => {
        settle = resolve;
      }),
  );
  /** The run's last state in the ledger, and then its request settling. */
  const finishRun = (status: string): void => {
    const id = `run-${String(snapshot.runtime.runOrder.length + 1)}`;
    snapshot.runtime.runOrder.push(id);
    snapshot.runtime.runs[id] = { status };
    settle();
  };
  const cancel = vi.fn(async (_requestId?: string) => undefined);
  const openChat = vi.fn(async (): Promise<string | undefined> => 'session-2');
  let handler: ChatExtraHandler = async () => undefined;
  const host = {
    backend: () => ({
      getUsage: async () => ({ month: { used: 0, periodKey: '2026-12' } }),
      usageRequest: async () => {
        throw new Error('no wallet');
      },
    }),
    chatView: {
      extras: {
        on: (_id: string, registered: ChatExtraHandler) => {
          handler = registered;
          return { dispose: () => undefined };
        },
      },
      holdsThread: (threadId: string) => threadId === 'thread-1',
      postExtra: async (_id: string, payload: Record<string, unknown>) => {
        posted.push(payload);
      },
    },
    configuration: {
      read: () => ({ agentMode: 'AUTO', permissionMode: options.permissionMode ?? 'MANUAL' }),
    },
    context: {
      workspaceState: {
        get: (key: string) => stored.get(key),
        update: async (key: string, value: unknown) => {
          stored.set(key, value);
        },
      },
    },
    coordinator: {
      cancel,
      captureAdmission: () => ({ boundarySignal: boundary.signal }),
      openChat,
      runAgent,
    },
    logger: { warn: vi.fn() },
    state: { snapshot, subscribe: () => () => undefined },
    studio: {},
    workspaceScope: { snapshot: () => ({ folders: [], selectedFolderKey: 'folder' }) },
  };
  const disposables = registerGoalMode(host as never);
  const send = (payload: unknown, sessionId = 'session-1') =>
    handler(payload, {
      sessionId,
      reply: async (answer) => {
        replies.push(answer as Record<string, unknown>);
      },
    });
  const dispose = (): void => {
    for (const disposable of disposables) disposable.dispose();
  };
  return {
    boundary,
    cancel,
    dispose,
    finishRun,
    openChat,
    posted,
    replies,
    runAgent,
    send,
    stored,
  };
}

async function startedGoal() {
  const test = harness();
  await test.send(start);
  await vi.waitFor(() => {
    expect(test.runAgent).toHaveBeenCalled();
  });
  return test;
}

function outcome(test: ReturnType<typeof harness>, value: string) {
  return vi.waitFor(() => {
    expect(test.posted.at(-1)?.outcome).toBe(value);
  });
}

describe('registerGoalMode', () => {
  beforeEach(() => {
    mocks.commands.clear();
    mocks.info.mockClear();
    mocks.warning.mockClear();
    mocks.workspace.isTrusted = true;
  });

  it('runs a turn in the same conversation, asks the user, and ends when they confirm', async () => {
    const test = await startedGoal();
    expect(test.runAgent.mock.calls[0]?.[0]).toMatchObject({
      contextMode: 'none',
      sessionId: 'session-1',
    });
    expect(test.stored.get(GOAL_MODE_ACTIVE_KEY)).toBe(true);

    test.finishRun('completed');
    await outcome(test, 'waiting');
    await test.send({ type: 'goalModeAnswer', passed: true });
    await outcome(test, 'stop-met');

    expect(test.posted.at(-1)?.usageText).toBe(
      'Turns 1 of 3 · Minutes 0 of 5 · Spend $0.00 of $1.00',
    );
    await vi.waitFor(() => {
      expect(test.stored.get(GOAL_MODE_ACTIVE_KEY)).toBeUndefined();
    });
    expect(mocks.info).toHaveBeenCalledTimes(1);
  });

  it('cancels exactly the run in progress on Stop', async () => {
    const test = await startedGoal();

    await test.send({ type: 'goalModeStop' });
    await outcome(test, 'stop-stopped');

    expect(test.cancel).toHaveBeenCalledWith(test.runAgent.mock.calls[0]?.[0].requestId);
  });

  it('ends when the account or workspace changes', async () => {
    const test = await startedGoal();

    test.boundary.abort();

    await outcome(test, 'stop-ended');
    expect(test.cancel).toHaveBeenCalled();
  });

  it('does not restart a run the user cancelled in the chat', async () => {
    const test = await startedGoal();

    test.finishRun('running');

    await outcome(test, 'stop-ended');
    expect(test.runAgent).toHaveBeenCalledTimes(1);
  });

  it('refuses an untrusted workspace', async () => {
    mocks.workspace.isTrusted = false;
    const test = harness();
    await test.send(start);

    expect(test.replies).toEqual([
      { type: 'goalModeRefused', refusal: 'Goal mode needs a trusted workspace.' },
    ]);
    expect(test.runAgent).not.toHaveBeenCalled();
  });

  it('tells the person the server needs an update, not that it lacks a runtime', async () => {
    const test = harness({ mode: 'legacy-v1' });
    await test.send(start);

    expect(test.replies).toEqual([
      {
        type: 'goalModeRefused',
        refusal: 'Your ClawAI server does not support goal mode yet. It needs an update.',
      },
    ]);
  });

  it.each([{ mode: 'legacy-v1' }, { permissionMode: 'PLAN' }])(
    'refuses to start with %j',
    async (options) => {
      const test = harness(options);
      await test.send(start);

      expect(test.replies.map((reply) => reply.type)).toEqual(['goalModeRefused']);
      expect(test.runAgent).not.toHaveBeenCalled();
    },
  );

  it.each([
    { ...start, maxSpendUsd: undefined },
    { ...start, maxTurns: 0 },
    { type: 'goalModeEditChecks', checks: [] },
  ])('refuses %j', async (message) => {
    const test = harness();
    await test.send(message);

    expect(test.replies.map((reply) => reply.type)).toEqual(['goalModeRefused']);
    expect(test.runAgent).not.toHaveBeenCalled();
  });

  it('leaves a mark when the window goes away', async () => {
    const test = await startedGoal();
    test.dispose();
    await outcome(test, 'stop-ended');

    expect(test.cancel).toHaveBeenCalled();
    expect(test.stored.get(GOAL_MODE_ACTIVE_KEY)).toBe(true);
    expect(mocks.info).not.toHaveBeenCalled();
  });

  it('says once, after a reload, that the goal ended, and starts nothing', () => {
    const test = harness({ stored: true });

    expect(mocks.warning).toHaveBeenCalledTimes(1);
    expect(test.stored.get(GOAL_MODE_ACTIVE_KEY)).toBeUndefined();
    expect(test.runAgent).not.toHaveBeenCalled();
  });

  it('opens the form in the new conversation the command creates, and only there', async () => {
    const test = harness();
    await mocks.commands.get('clawAI.startGoalMode')?.();

    await test.send({ type: 'goalModeSync' }, 'sidebar');
    expect(test.replies).toEqual([]);
    await test.send({ type: 'goalModeSync' }, 'session-2');
    await test.send({ type: 'goalModeSync' }, 'session-3');

    expect(test.replies).toEqual([{ type: 'goalModeOpen' }]);
  });

  it('says so when no conversation could be opened', async () => {
    const test = harness();
    test.openChat.mockResolvedValueOnce(undefined);

    await mocks.commands.get('clawAI.startGoalMode')?.();

    expect(mocks.warning).toHaveBeenCalledTimes(1);
  });
});
