import { beforeEach, describe, expect, it, vi } from 'vitest';

const editor = vi.hoisted(() => ({
  input: vi.fn(),
  pick: vi.fn(),
  warning: vi.fn(async () => undefined),
}));
vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...values: unknown[]) =>
      message.replace(/\{(\d)\}/gu, (_, index: string) => String(values[Number(index)])),
  },
  ProgressLocation: { Notification: 15 },
  window: {
    showInputBox: editor.input,
    showQuickPick: editor.pick,
    showWarningMessage: editor.warning,
    withProgress: (_options: unknown, run: () => Promise<unknown>) => run(),
  },
}));

import { askSideQuestion } from '../../src/services/side-question-command';

import type { RewindableMessage } from '../../src/core/conversation-rewind.types';

function harness(threadId: string | null = 't-1') {
  const messages: RewindableMessage[] = [
    { id: 'm-1', role: 'USER', content: 'Pick a library' },
    { id: 'm-2', role: 'ASSISTANT', content: 'I picked zod' },
  ];
  const listMessages = vi.fn(async (_threadId: string, _limit: number) => messages);
  const scratchThreadId = vi.fn(async () => 't-side');
  const ask = vi.fn(async (_threadId: string, _prompt: string) => 'Because it is typed.');
  const openAnswer = vi.fn(async (_markdown: string): Promise<void> => undefined);
  const run = () =>
    askSideQuestion({
      activeThreadId: () => threadId ?? undefined,
      listMessages,
      scratchThreadId,
      ask,
      openAnswer,
    });
  return { ask, listMessages, openAnswer, run, scratchThreadId };
}

const choose = (include: boolean) =>
  editor.pick.mockImplementationOnce(async (items: readonly { include: boolean }[]) =>
    items.find((item) => item.include === include),
  );

beforeEach(() => {
  editor.input.mockReset().mockResolvedValue(' Why zod? ');
  editor.pick.mockReset();
  editor.warning.mockClear();
});

describe('askSideQuestion', () => {
  it('sends the conversation as quoted background, to the side thread only', async () => {
    const view = harness();
    choose(true);

    await view.run();

    const [threadId, prompt] = view.ask.mock.calls[0] ?? [];
    expect(threadId).toBe('t-side');
    expect(prompt).toContain('I picked zod');
    expect(prompt?.endsWith('Why zod?')).toBe(true);
    expect(view.openAnswer.mock.calls[0]?.[0]).toContain('Because it is typed.');
  });

  it('says how much would be sent before sending it', async () => {
    const view = harness();
    choose(true);

    await view.run();

    const items = editor.pick.mock.calls[0]?.[0] as readonly { detail: string }[];
    expect(items[0]?.detail).toContain('2 messages, 26 characters');
  });

  it('sends the question alone when the user leaves the conversation out', async () => {
    const view = harness();
    choose(false);

    await view.run();

    expect(view.ask).toHaveBeenCalledWith('t-side', 'Why zod?');
  });

  it('sends nothing when the user backs out of the choice', async () => {
    const view = harness();
    editor.pick.mockResolvedValueOnce(undefined);

    await view.run();

    expect(view.scratchThreadId).not.toHaveBeenCalled();
    expect(view.ask).not.toHaveBeenCalled();
  });

  it('sends nothing for an empty question', async () => {
    const view = harness();
    editor.input.mockResolvedValueOnce('  ');

    await view.run();

    expect(editor.pick).not.toHaveBeenCalled();
    expect(view.ask).not.toHaveBeenCalled();
  });

  it('asks without a choice when no conversation is open', async () => {
    const view = harness(null);

    await view.run();

    expect(view.listMessages).not.toHaveBeenCalled();
    expect(editor.pick).not.toHaveBeenCalled();
    expect(view.ask).toHaveBeenCalledWith('t-side', 'Why zod?');
  });

  it('keeps the question and says so when the conversation cannot be read', async () => {
    const view = harness();
    view.listMessages.mockRejectedValueOnce(new Error('offline'));

    await view.run();

    expect(editor.warning).toHaveBeenCalledTimes(1);
    expect(view.ask).toHaveBeenCalledWith('t-side', 'Why zod?');
  });

  it('lets a refused question reach the caller and opens nothing', async () => {
    const view = harness();
    choose(true);
    view.ask.mockRejectedValueOnce(new Error('refused'));

    await expect(view.run()).rejects.toThrow('refused');
    expect(view.openAnswer).not.toHaveBeenCalled();
  });
});
