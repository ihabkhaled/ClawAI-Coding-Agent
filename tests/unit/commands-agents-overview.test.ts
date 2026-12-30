import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { FeatureHost } from '../../src/services/feature-host.types';

type Handler = (target?: unknown) => Promise<void>;

const mock = vi.hoisted(() => ({
  commands: new Map<string, Handler>(),
  executeCommand: vi.fn(async (_command: string) => undefined),
  information: vi.fn(async (_message: string, _options?: { detail?: string }) => undefined),
  error: vi.fn(async (_message: string) => undefined),
  warning: vi.fn(async (_message: string): Promise<string | undefined> => undefined),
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
    createTreeView: () => ({ badge: undefined, dispose: vi.fn() }),
    showInformationMessage: mock.information,
    showErrorMessage: mock.error,
    showWarningMessage: mock.warning,
  },
  commands: {
    executeCommand: mock.executeCommand,
    registerCommand: (id: string, run: Handler) => {
      mock.commands.set(id, run);
      return { dispose: vi.fn() };
    },
  },
}));

const { registerAgentsOverview } =
  await import('../../src/services/features/agents-overview-feature');

const receipt = { sessionId: 'process:1', pid: 7 };
const approval = { id: 'a1', kind: 'command', title: 'Run npm test', message: 'Allow?' };

function setup(options: { processes?: unknown[]; schedules?: unknown[]; approval?: unknown } = {}) {
  const none = () => () => undefined;
  const calls = {
    cancelRequest: vi.fn(async (_id?: string) => undefined),
    cancelSubAgent: vi.fn(),
    terminate: vi.fn(async (_receipt: unknown) => undefined),
    reveal: vi.fn((_receipt: unknown) => true),
    remove: vi.fn(async (_id: string) => true),
    resolveApproval: vi.fn(),
  };
  const host = {
    state: {
      snapshot: {
        agentRuns: {},
        approvalRequest: options.approval,
        questionRequest: undefined,
        generationQueue: {
          active: [{ id: 'r1', kind: 'agent', prompt: 'Go', startedAt: 1 }],
          capacity: 2,
          pending: [],
        },
        runtime: { runs: {} },
      },
      subscribe: none,
    },
    coordinator: {
      cancel: calls.cancelRequest,
      interruptions: { resolveApproval: calls.resolveApproval },
    },
    studio: {
      cancel: vi.fn(async () => undefined),
      subAgents: {
        list: () => [{ taskId: 't1', goal: 'Write tests', status: 'running', tokens: 5 }],
        subscribe: none,
        cancel: calls.cancelSubAgent,
      },
      processes: {
        list: () => options.processes ?? [{ receipt, title: 'dev server', lifecycle: 'running' }],
        subscribe: none,
        terminate: calls.terminate,
        reveal: calls.reveal,
      },
      schedules: {
        list: () =>
          options.schedules ?? [
            { id: 's1', label: 'Nightly', prompt: 'audit it', nextRunAt: 5, runs: 1, maxRuns: 3 },
          ],
        subscribe: none,
        remove: calls.remove,
      },
    },
    chatView: {},
  } as unknown as FeatureHost;
  registerAgentsOverview(host);
  return calls;
}

beforeEach(() => {
  vi.clearAllMocks();
  mock.commands.clear();
});

describe('clawAI.openAgentsOverviewRow', () => {
  it('is registered under its own id', () => {
    setup();
    expect(mock.commands.has('clawAI.openAgentsOverviewRow')).toBe(true);
  });

  it('focuses the chat view for a sub-agent row', async () => {
    setup();
    await mock.commands.get('clawAI.openAgentsOverviewRow')?.('sub-agent:t1');
    expect(mock.executeCommand.mock.calls).toEqual([['clawAI.chat.focus']]);
  });

  it('accepts the tree item a row button passes, not only the id', async () => {
    const calls = setup();
    await mock.commands.get('clawAI.openAgentsOverviewRow')?.({
      id: 'background-process:process:1',
    });
    expect(calls.reveal).toHaveBeenCalledWith(receipt);
  });

  it('reports a process that ended between render and click as an error', async () => {
    const calls = setup({ processes: [{ receipt, title: 'dev', lifecycle: 'running' }] });
    calls.reveal.mockImplementationOnce(() => {
      throw new Error('terminal gone');
    });
    await mock.commands.get('clawAI.openAgentsOverviewRow')?.('background-process:process:1');
    expect(mock.error.mock.calls[0]?.[0]).toContain('terminal gone');
  });

  it('does nothing visible beyond a note for a schedule that vanished', async () => {
    setup();
    await mock.commands.get('clawAI.openAgentsOverviewRow')?.('scheduled-run:gone');
    expect(mock.information).toHaveBeenCalledTimes(1);
    expect(mock.information.mock.calls[0]?.[1]).toBeUndefined();
  });

  it('says nothing was done when no row is given', async () => {
    setup();
    await mock.commands.get('clawAI.openAgentsOverviewRow')?.();
    expect(mock.information.mock.calls[0]?.[0]).toContain('no longer in the list');
    expect(mock.executeCommand).not.toHaveBeenCalled();
  });
});

describe('clawAI.stopAgentsOverviewRow', () => {
  it('cancels exactly the named chat request', async () => {
    const calls = setup();
    await mock.commands.get('clawAI.stopAgentsOverviewRow')?.('chat:request:r1');
    expect(calls.cancelRequest.mock.calls).toEqual([['r1']]);
    expect(calls.cancelSubAgent).not.toHaveBeenCalled();
  });

  it('terminates the process with its receipt', async () => {
    const calls = setup();
    await mock.commands.get('clawAI.stopAgentsOverviewRow')?.('background-process:process:1');
    expect(calls.terminate.mock.calls).toEqual([[receipt]]);
  });

  it('does not terminate a process that ended before the click', async () => {
    const processes = [{ receipt, title: 'dev', lifecycle: 'running' }];
    const calls = setup({ processes });
    processes.length = 0;
    await mock.commands.get('clawAI.stopAgentsOverviewRow')?.('background-process:process:1');
    expect(calls.terminate).not.toHaveBeenCalled();
    expect(mock.error.mock.calls[0]?.[0]).toContain('already ended');
  });

  it('keeps a schedule when the user dismisses the confirmation', async () => {
    const calls = setup();
    mock.warning.mockResolvedValueOnce(undefined);
    await mock.commands.get('clawAI.stopAgentsOverviewRow')?.('scheduled-run:s1');
    expect(mock.warning).toHaveBeenCalledTimes(1);
    expect(calls.remove).not.toHaveBeenCalled();
  });

  it('deletes the schedule once the user confirms', async () => {
    const calls = setup();
    mock.warning.mockResolvedValueOnce('Delete');
    await mock.commands.get('clawAI.stopAgentsOverviewRow')?.('scheduled-run:s1');
    expect(calls.remove).toHaveBeenCalledWith('s1');
  });

  it('shows the failure when the cancel throws', async () => {
    const calls = setup();
    calls.cancelRequest.mockRejectedValueOnce(new Error('busy'));
    await mock.commands.get('clawAI.stopAgentsOverviewRow')?.('chat:request:r1');
    expect(mock.error.mock.calls[0]?.[0]).toContain('busy');
  });

  it('ignores a target that is not a row', async () => {
    const calls = setup();
    await mock.commands.get('clawAI.stopAgentsOverviewRow')?.({ id: '' });
    expect(calls.cancelRequest).not.toHaveBeenCalled();
    expect(mock.information).toHaveBeenCalledTimes(1);
  });
});

describe('clawAI.approveAgentsOverviewRow', () => {
  it('shows the approval card and never answers it', async () => {
    const calls = setup({ approval });
    await mock.commands.get('clawAI.approveAgentsOverviewRow')?.('chat:approval:a1');
    expect(mock.executeCommand.mock.calls).toEqual([['clawAI.chat.focus']]);
    expect(calls.resolveApproval).not.toHaveBeenCalled();
  });

  it('refuses once the approval has been answered elsewhere', async () => {
    setup();
    await mock.commands.get('clawAI.approveAgentsOverviewRow')?.('chat:approval:a1');
    expect(mock.executeCommand).not.toHaveBeenCalled();
    expect(mock.information).toHaveBeenCalledTimes(1);
  });

  it('shows the failure if the chat view cannot be focused', async () => {
    setup({ approval });
    mock.executeCommand.mockRejectedValueOnce(new Error('no view'));
    await mock.commands.get('clawAI.approveAgentsOverviewRow')?.('chat:approval:a1');
    expect(mock.error.mock.calls[0]?.[0]).toContain('no view');
  });
});
