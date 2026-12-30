import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { FeatureHost } from '../../src/services/feature-host.types';

interface TestTree {
  getChildren(): { id?: string; label: string; contextValue?: string }[];
}

const mock = vi.hoisted(() => ({
  commands: new Map<string, (target?: unknown) => Promise<void>>(),
  executeCommand: vi.fn(async (_command: string) => undefined),
  information: vi.fn(async (_message: string, _options?: { detail?: string }) => undefined),
  error: vi.fn(async (_message: string) => undefined),
  warning: vi.fn(async (_message: string): Promise<string | undefined> => undefined),
  view: { badge: undefined as { value: number } | undefined, dispose: vi.fn() },
  tree: undefined as TestTree | undefined,
}));

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...args: unknown[]) =>
      message.replace(/\{(\d+)\}/gu, (_, index: string) => String(args[Number(index)])),
  },
  TreeItem: class {
    constructor(readonly label: string) {}
  },
  ThemeIcon: class {
    constructor(readonly id?: string) {}
  },
  ThemeColor: class {
    constructor(readonly id?: string) {}
  },
  EventEmitter: class {
    readonly event = vi.fn();
    readonly fire = vi.fn();
    readonly dispose = vi.fn();
  },
  window: {
    createTreeView: (_id: string, options: { treeDataProvider: TestTree }) => {
      mock.tree = options.treeDataProvider;
      return mock.view;
    },
    showInformationMessage: mock.information,
    showErrorMessage: mock.error,
    showWarningMessage: mock.warning,
  },
  commands: {
    executeCommand: mock.executeCommand,
    registerCommand: (id: string, run: (target?: unknown) => Promise<void>) => {
      mock.commands.set(id, run);
      return { dispose: vi.fn() };
    },
  },
}));

const { registerAgentsOverview } =
  await import('../../src/services/features/agents-overview-feature');

const receipt = {
  sessionId: 'process:1',
  ownerId: 'owner',
  runId: 'runtime-0001',
  targetId: 'target:workspace',
  pid: 7,
  executableHash: 'sha256:0',
  startedAt: '2026-12-23T10:00:00.000Z',
};

function setup(patch: Record<string, unknown> = {}) {
  const none = () => () => undefined;
  const calls = {
    cancelRequest: vi.fn(async (_id?: string) => undefined),
    cancelStudio: vi.fn(async () => undefined),
    cancelSubAgent: vi.fn(),
    terminate: vi.fn(async () => undefined),
    reveal: vi.fn(() => true),
    remove: vi.fn(async () => true),
    resolveApproval: vi.fn(),
  };
  const host = {
    state: {
      snapshot: {
        agentRuns: {},
        approvalRequest: undefined,
        questionRequest: undefined,
        generationQueue: { active: [], capacity: 2, pending: [] },
        runtime: { runs: {} },
        ...patch,
      },
      subscribe: none,
    },
    coordinator: {
      cancel: calls.cancelRequest,
      interruptions: { resolveApproval: calls.resolveApproval },
    },
    studio: {
      cancel: calls.cancelStudio,
      subAgents: {
        list: () => [{ taskId: 't1', goal: 'Write tests', status: 'running', tokens: 5 }],
        subscribe: none,
        cancel: calls.cancelSubAgent,
      },
      processes: {
        list: () => [{ receipt, title: 'dev server', lifecycle: 'running' }],
        subscribe: none,
        terminate: calls.terminate,
        reveal: calls.reveal,
      },
      schedules: {
        list: () => [
          { id: 's1', label: 'Nightly', prompt: 'audit it', nextRunAt: 5, runs: 1, maxRuns: 3 },
        ],
        subscribe: none,
        remove: calls.remove,
      },
    },
    chatView: {},
  } as unknown as FeatureHost;
  const disposables = registerAgentsOverview(host);
  return { calls, disposables };
}

const run = (verb: 'approve' | 'open' | 'stop', target?: unknown) =>
  mock.commands.get(`clawAI.${verb}AgentsOverviewRow`)?.(target);

const approvalState = {
  approvalRequest: { id: 'a1', kind: 'command', title: 'Run npm test', message: 'Allow?' },
};

beforeEach(() => {
  vi.clearAllMocks();
  mock.commands.clear();
  mock.view.badge = undefined;
});

describe('registerAgentsOverview', () => {
  it('renders every row and sets the badge to what waits on the user', () => {
    setup(approvalState);
    expect(mock.tree?.getChildren().map(({ id }) => id)).toEqual([
      'chat:approval:a1',
      'sub-agent:t1',
      'background-process:process:1',
      'scheduled-run:s1',
    ]);
    expect(mock.view.badge?.value).toBe(1);
  });

  it('shows no badge when nothing waits on the user', () => {
    setup();
    expect(mock.view.badge).toBeUndefined();
  });

  it('Approve opens the chat card and never answers the approval itself', async () => {
    const { calls } = setup(approvalState);
    await run('approve', 'chat:approval:a1');
    expect(mock.executeCommand.mock.calls).toEqual([['clawAI.chat.focus']]);
    expect(calls.resolveApproval).not.toHaveBeenCalled();
  });

  it('refuses Approve on a row that has no approval', async () => {
    setup();
    await run('approve', 'sub-agent:t1');
    expect(mock.executeCommand).not.toHaveBeenCalled();
    expect(mock.information).toHaveBeenCalledTimes(1);
  });

  it('stops exactly the request, sub-agent or process the row names', async () => {
    const { calls } = setup({
      generationQueue: {
        active: [{ id: 'r1', kind: 'agent', prompt: 'Go', startedAt: 1 }],
        capacity: 2,
        pending: [],
      },
    });
    await run('stop', 'chat:request:r1');
    await run('stop', { id: 'sub-agent:t1' });
    await run('stop', 'background-process:process:1');
    expect(calls.cancelRequest.mock.calls).toEqual([['r1']]);
    expect(calls.cancelSubAgent.mock.calls).toEqual([['t1']]);
    expect(calls.terminate.mock.calls).toEqual([[receipt]]);
    expect(calls.cancelStudio).not.toHaveBeenCalled();
  });

  it('stops a resumed run through the studio and drops its row', async () => {
    const { calls } = setup({ runtime: { runs: { r9: { runId: 'r9', status: 'running' } } } });
    await run('stop', 'chat:run:r9');
    expect(calls.cancelStudio).toHaveBeenCalledTimes(1);
    expect(mock.tree?.getChildren().map(({ id }) => id)).not.toContain('chat:run:r9');
  });

  it('deletes a schedule only after the user confirms', async () => {
    const { calls } = setup();
    await run('stop', 'scheduled-run:s1');
    expect(calls.remove).not.toHaveBeenCalled();
    mock.warning.mockResolvedValueOnce('Delete');
    await run('stop', 'scheduled-run:s1');
    expect(calls.remove).toHaveBeenCalledWith('s1');
  });

  it('opens a process terminal, and says so when it was closed', async () => {
    const { calls } = setup();
    await run('open', 'background-process:process:1');
    expect(calls.reveal).toHaveBeenCalledWith(receipt);
    expect(mock.information).not.toHaveBeenCalled();
    calls.reveal.mockReturnValueOnce(false);
    await run('open', 'background-process:process:1');
    expect(mock.information.mock.calls[0]?.[0]).toContain('still running');
  });

  it('shows the full prompt of a schedule', async () => {
    setup();
    await run('open', 'scheduled-run:s1');
    expect(mock.information.mock.calls[0]?.[1]?.detail).toContain('audit it');
  });

  it.each([undefined, 7, {}, 'chat:request:gone', 'chat:approval:forged'])(
    'does nothing for the unknown target %j',
    async (target) => {
      const { calls } = setup(approvalState);
      await run('stop', target);
      expect(calls.cancelRequest).not.toHaveBeenCalled();
      expect(calls.cancelStudio).not.toHaveBeenCalled();
      expect(mock.information).toHaveBeenCalledTimes(1);
    },
  );

  it('reports a stop that failed instead of hiding it', async () => {
    const { calls } = setup();
    calls.terminate.mockRejectedValueOnce(new Error('access denied'));
    await run('stop', 'background-process:process:1');
    expect(mock.error.mock.calls[0]?.[0]).toContain('access denied');
  });

  it('returns everything it registered, so deactivation removes it', () => {
    const { disposables } = setup();
    expect(disposables).toHaveLength(6);
    for (const disposable of disposables) disposable.dispose();
    expect(mock.view.dispose).toHaveBeenCalledTimes(1);
  });
});
