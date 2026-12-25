import { describe, expect, it, vi } from 'vitest';

const editor = vi.hoisted(() => ({ pick: vi.fn(), input: vi.fn() }));
vi.mock('vscode', () => ({
  l10n: { t: (message: string) => message },
  ProgressLocation: { Notification: 15 },
  workspace: {
    openTextDocument: async () => ({}),
    getConfiguration: () => ({ inspect: () => undefined, get: () => undefined }),
  },
  window: {
    showInputBox: editor.input,
    showQuickPick: editor.pick,
    showTextDocument: async () => undefined,
    showWarningMessage: async () => undefined,
    showInformationMessage: async () => undefined,
    withProgress: (_options: unknown, run: () => Promise<unknown>) => run(),
  },
  Uri: { from: () => ({ path: '/answer.md' }) },
  languages: { setTextDocumentLanguage: async () => undefined },
  commands: { executeCommand: async () => undefined },
  ViewColumn: { Beside: -2 },
}));

vi.mock('../../src/services/side-answer-document', () => ({
  openSideAnswer: async () => undefined,
}));

import { coordinatorCommands } from '../../src/services/agent-coordinator-commands';

describe('"Ask a side question" on the new engine', () => {
  it('asks through the one-answer run and sends nothing on the older engine', async () => {
    editor.input.mockResolvedValue('Why zod?');
    editor.pick.mockImplementation(async (items: readonly unknown[]) => items[0]);
    const sendMessage = vi.fn();
    const openStream = vi.fn();
    const oneAnswer = vi.fn(async (_request: unknown) => 'Because it is typed.');
    const commands = coordinatorCommands({
      view: () => ({ activeThreadId: () => 't-1' }),
      backend: () => ({
        listMessages: async () => [{ id: 'm-1', role: 'USER', content: 'Pick a library' }],
        sendMessage,
        openStream,
      }),
      configuration: () => ({ read: () => ({ routingMode: 'AUTO' }) }),
      state: () => ({ snapshot: { models: [] } }),
      sideQuestions: () => ({ open: async () => 't-side' }),
      oneAnswer: () => oneAnswer,
    } as never);

    await commands.askSideQuestion();

    expect(oneAnswer).toHaveBeenCalledWith(
      expect.objectContaining({ threadId: 't-side' }),
      undefined,
    );
    expect(sendMessage).not.toHaveBeenCalled();
    expect(openStream).not.toHaveBeenCalled();
  });
});
