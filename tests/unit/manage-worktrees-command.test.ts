import { beforeEach, describe, expect, it, vi } from 'vitest';

const windowMock = vi.hoisted(() => ({
  showInformationMessage: vi.fn(),
  showWarningMessage: vi.fn(),
  showQuickPick: vi.fn(),
  withProgress: vi.fn(async (_options: unknown, task: () => Promise<unknown>) => task()),
}));

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...values: string[]) =>
      message.replaceAll(/\{(\d+)\}/gu, (_all, index: string) => values[Number(index)] ?? ''),
  },
  ProgressLocation: { Notification: 15 },
  window: windowMock,
}));

const { manageWorktrees } = await import('../../src/services/manage-worktrees-command');

const finished = { path: '/storage/agent-worktrees/one', branch: 'clawai/one' };
const busy = {
  path: '/storage/agent-worktrees/two',
  branch: 'clawai/two',
  blocker: 'uncommitted',
} as const;

function ports(listed: readonly (typeof finished | typeof busy)[]) {
  return {
    list: vi.fn(async () => listed),
    remove: vi.fn(async () => ({ removed: true, unlinked: 0 }) as const),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('manageWorktrees', () => {
  it('says so when the agent has no worktrees', async () => {
    const parts = ports([]);

    await manageWorktrees(parts);

    expect(windowMock.showInformationMessage).toHaveBeenCalledWith(
      'The agent has no worktrees for this folder.',
    );
    expect(windowMock.showQuickPick).not.toHaveBeenCalled();
    expect(parts.remove).not.toHaveBeenCalled();
  });

  it('removes nothing when the list is closed', async () => {
    windowMock.showQuickPick.mockResolvedValue(undefined);
    const parts = ports([finished]);

    await manageWorktrees(parts);

    expect(parts.remove).not.toHaveBeenCalled();
  });

  it('shows why a worktree stays and never asks to remove it', async () => {
    windowMock.showQuickPick.mockResolvedValue({ worktree: busy });
    const parts = ports([finished, busy]);

    await manageWorktrees(parts);

    const items = windowMock.showQuickPick.mock.calls[0]?.[0] as readonly { description: string }[];
    expect(items.map(({ description }) => description)).toEqual([
      'Finished, can be removed',
      'Has uncommitted changes',
    ]);
    expect(windowMock.showWarningMessage).toHaveBeenCalledWith(
      'The worktree was kept. Reason: Has uncommitted changes',
    );
    expect(parts.remove).not.toHaveBeenCalled();
  });

  it('removes nothing unless the person confirms', async () => {
    windowMock.showQuickPick.mockResolvedValue({ worktree: finished });
    windowMock.showWarningMessage.mockResolvedValue(undefined);
    const parts = ports([finished]);

    await manageWorktrees(parts);

    expect(windowMock.showWarningMessage).toHaveBeenCalledWith(
      `Remove the worktree ${finished.path}?`,
      expect.objectContaining({ modal: true }),
      'Remove worktree',
    );
    expect(parts.remove).not.toHaveBeenCalled();
  });

  it('removes the confirmed worktree and reports it', async () => {
    windowMock.showQuickPick.mockResolvedValue({ worktree: finished });
    windowMock.showWarningMessage.mockResolvedValue('Remove worktree');
    const parts = ports([finished]);

    await manageWorktrees(parts);

    expect(parts.remove).toHaveBeenCalledWith(finished.path);
    expect(windowMock.showInformationMessage).toHaveBeenCalledWith('The worktree was removed.');
  });

  it('reports a refusal found at the last check', async () => {
    windowMock.showQuickPick.mockResolvedValue({ worktree: finished });
    windowMock.showWarningMessage.mockResolvedValue('Remove worktree');
    const parts = ports([finished]);
    parts.remove.mockResolvedValue({ removed: false, unlinked: 0, blocker: 'unpushed' } as never);

    await manageWorktrees(parts);

    expect(windowMock.showWarningMessage).toHaveBeenLastCalledWith(
      'The worktree was kept. Reason: Has commits that are on no other branch and not pushed',
    );
    expect(windowMock.showInformationMessage).not.toHaveBeenCalled();
  });
});
