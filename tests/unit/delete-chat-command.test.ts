import { beforeEach, describe, expect, it, vi } from 'vitest';

const warned = vi.hoisted(() => vi.fn());
const picked = vi.hoisted(() => vi.fn());

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, value?: string) => message.replace('{0}', value ?? ''),
  },
  window: { showWarningMessage: warned, showQuickPick: picked },
}));

import { deleteChat } from '../../src/services/thread-organization-command';

const request = vi.fn();
const forget = vi.fn();
const refreshHistory = vi.fn();
const dependencies = {
  backend: () => ({ fileRequest: request }) as never,
  state: () => ({ snapshot: { history: [{ id: 'thread-1', title: 'Old chat' }] } }) as never,
  refreshHistory,
  forget,
};
const row = { command: { arguments: ['thread-1'] } };

describe('deleting a conversation', () => {
  beforeEach(() => vi.clearAllMocks());

  it('asks in a modal first, and deletes nothing without the answer', async () => {
    warned.mockResolvedValue(undefined);
    await deleteChat(dependencies, row);

    expect(warned.mock.calls[0]?.[0]).toBe('Delete the conversation "Old chat"?');
    expect(warned.mock.calls[0]?.[1]).toMatchObject({ modal: true });
    expect(request).not.toHaveBeenCalled();
    expect(forget).not.toHaveBeenCalled();
  });

  it('deletes the row it was asked on and closes its tabs', async () => {
    warned.mockResolvedValue('Delete permanently');
    await deleteChat(dependencies, row);

    expect(picked).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledWith('/chat-threads/thread-1', expect.anything(), {
      method: 'DELETE',
    });
    expect(forget).toHaveBeenCalledWith('thread-1');
    expect(refreshHistory).toHaveBeenCalled();
  });
});
