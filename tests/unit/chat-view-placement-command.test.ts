import { describe, expect, it, vi } from 'vitest';

import { moveChatViewToSideBar } from '../../src/services/chat-view-placement-command';

function ports(execute: (command: string, ...args: readonly unknown[]) => Promise<unknown>) {
  return { execute: vi.fn(execute) };
}

describe('moveChatViewToSideBar', () => {
  it('moves the chat view straight into the Secondary Side Bar container', async () => {
    const parts = ports(async () => undefined);

    const outcome = await moveChatViewToSideBar('secondary', parts);

    expect(outcome).toBe('moved');
    expect(parts.execute).toHaveBeenCalledTimes(1);
    expect(parts.execute).toHaveBeenCalledWith('vscode.moveViews', {
      viewIds: ['clawAI.chat'],
      destinationId: 'workbench.view.extension.clawAISecondary',
    });
  });

  it('moves it back into the Activity Bar container', async () => {
    const parts = ports(async () => undefined);

    const outcome = await moveChatViewToSideBar('primary', parts);

    expect(outcome).toBe('moved');
    expect(parts.execute).toHaveBeenCalledWith('vscode.moveViews', {
      viewIds: ['clawAI.chat'],
      destinationId: 'workbench.view.extension.clawAI',
    });
  });

  it('opens the Move View picker when VS Code no longer has the direct command', async () => {
    const parts = ports(async (command) => {
      if (command === 'vscode.moveViews') throw new Error("command 'vscode.moveViews' not found");
      return undefined;
    });

    const outcome = await moveChatViewToSideBar('secondary', parts);

    expect(outcome).toBe('picker');
    expect(parts.execute.mock.calls.map(([command]) => command)).toEqual([
      'vscode.moveViews',
      'clawAI.chat.focus',
      'workbench.action.moveFocusedView',
    ]);
  });

  it('lets a failure of the picker itself reach the caller instead of hiding it', async () => {
    const parts = ports(async (command) => {
      if (command !== 'clawAI.chat.focus') throw new Error(`${command} failed`);
      return undefined;
    });

    await expect(moveChatViewToSideBar('secondary', parts)).rejects.toThrow(
      'workbench.action.moveFocusedView failed',
    );
  });

  it('never passes anything but fixed ids to VS Code', async () => {
    const parts = ports(async () => undefined);

    await moveChatViewToSideBar('secondary', parts);
    await moveChatViewToSideBar('primary', parts);

    const text = JSON.stringify(parts.execute.mock.calls);
    expect(text).not.toMatch(/token|password|secret|prompt/iu);
  });
});
