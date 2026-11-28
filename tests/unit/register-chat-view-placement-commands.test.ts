import { beforeEach, describe, expect, it, vi } from 'vitest';

const commandsMock = vi.hoisted(() => ({
  registerCommand: vi.fn((id: string, handler: () => Promise<void>) => ({
    id,
    handler,
    dispose: vi.fn(),
  })),
  executeCommand: vi.fn<(command: string, ...args: unknown[]) => Promise<unknown>>(),
}));

vi.mock('vscode', () => ({ commands: commandsMock }));

const { registerChatViewPlacementCommands } =
  await import('../../src/services/register-chat-view-placement-commands');

interface Registered {
  readonly id: string;
  readonly handler: () => Promise<void>;
}

describe('registerChatViewPlacementCommands', () => {
  beforeEach(() => {
    commandsMock.registerCommand.mockClear();
    commandsMock.executeCommand.mockReset();
    commandsMock.executeCommand.mockResolvedValue(undefined);
  });

  it('registers both palette commands', () => {
    const disposables = registerChatViewPlacementCommands() as unknown as Registered[];

    expect(disposables.map((entry) => entry.id)).toEqual([
      'clawAI.moveChatToSecondarySideBar',
      'clawAI.moveChatToPrimarySideBar',
    ]);
  });

  it('moves the chat to the Secondary Side Bar when asked', async () => {
    const [secondary] = registerChatViewPlacementCommands() as unknown as Registered[];

    await secondary?.handler();

    expect(commandsMock.executeCommand).toHaveBeenCalledWith('vscode.moveViews', {
      viewIds: ['clawAI.chat'],
      destinationId: 'workbench.view.extension.clawAISecondary',
    });
  });

  it('moves the chat back to the Primary Side Bar when asked', async () => {
    const [, primary] = registerChatViewPlacementCommands() as unknown as Registered[];

    await primary?.handler();

    expect(commandsMock.executeCommand).toHaveBeenCalledWith('vscode.moveViews', {
      viewIds: ['clawAI.chat'],
      destinationId: 'workbench.view.extension.clawAI',
    });
  });

  it('opens the picker through VS Code when the direct move is refused', async () => {
    commandsMock.executeCommand.mockImplementation(async (command: string) => {
      if (command === 'vscode.moveViews') throw new Error('not found');
      return undefined;
    });
    const [secondary] = registerChatViewPlacementCommands() as unknown as Registered[];

    await secondary?.handler();

    expect(commandsMock.executeCommand).toHaveBeenCalledWith('clawAI.chat.focus');
    expect(commandsMock.executeCommand).toHaveBeenCalledWith('workbench.action.moveFocusedView');
  });
});
