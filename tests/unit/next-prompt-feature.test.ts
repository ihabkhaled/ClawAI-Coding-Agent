import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const editor = vi.hoisted((): { setting: unknown; trusted: boolean } => ({
  setting: true,
  trusted: true,
}));
vi.mock('vscode', () => ({
  l10n: { t: (message: string) => message },
  workspace: {
    get isTrusted() {
      return editor.trusted;
    },
    getConfiguration: () => ({
      inspect: () => ({ globalValue: editor.setting, workspaceValue: true }),
    }),
  },
}));

import { NEXT_PROMPT_SETTLE_MS } from '../../src/core/next-prompt.constants';
import { registerNextPrompt } from '../../src/services/features/next-prompt-feature';
import { ChatExtraRouter } from '../../src/webview/chat-extras';

import type { FeatureHost, ModelHelperRequest } from '../../src/services/feature-host.types';

const history = (count: number) => [{ id: 't-1', _count: { messages: count } }];

function harness() {
  const extras = new ChatExtraRouter();
  let snapshot: Record<string, unknown> = {
    agentMode: 'AUTO',
    busy: false,
    connected: true,
    history: history(2),
    runtime: { runOrder: [], runs: {} },
    user: { id: 'u-1' },
  };
  let listener: (next: unknown) => void = () => undefined;
  const unsubscribe = vi.fn();
  const ask = vi.fn(
    async (_input: ModelHelperRequest, _signal?: AbortSignal): Promise<string> => 'Run the tests',
  );
  const listMessages = vi.fn(async (_threadId: string, _limit: number) => [
    { id: 'm-1', role: 'USER', content: 'Fix it', createdAt: '2026-12-23T00:00:00Z' },
    { id: 'm-2', role: 'ASSISTANT', content: 'Fixed.', createdAt: '2026-12-23T00:01:00Z' },
  ]);
  const postExtra = vi.fn(async (_id: string, _payload: unknown): Promise<void> => undefined);
  const warn = vi.fn();
  const stored = new Map<string, unknown>();
  const host = {
    context: {
      globalState: {
        get: (key: string) => stored.get(key),
        update: async (key: string, value: unknown) => {
          stored.set(key, value);
        },
      },
    },
    backend: () => ({ listMessages }),
    chatView: { extras, postExtra },
    logger: { warn },
    models: { ask },
    state: {
      get snapshot() {
        return snapshot;
      },
      subscribe: (next: (value: unknown) => void) => {
        listener = next;
        next(snapshot);
        return unsubscribe;
      },
    },
  } as unknown as FeatureHost;
  const disposables = registerNextPrompt(host);
  const update = (patch: Record<string, unknown>): void => {
    snapshot = { ...snapshot, ...patch };
    listener(snapshot);
  };
  const post = vi.fn(async (_message: unknown) => true);
  const send = (payload: unknown) =>
    extras.handle({ type: 'extra', extra: 'next-prompt', payload }, 'panel-1', post);
  let count = 2;
  const finish = async (): Promise<void> => {
    count += 2;
    update({ busy: true });
    update({ history: history(count) });
    update({ busy: false });
    await vi.advanceTimersByTimeAsync(NEXT_PROMPT_SETTLE_MS);
  };
  return {
    ask,
    disposables,
    finish,
    listMessages,
    post,
    postExtra,
    send,
    stored,
    unsubscribe,
    update,
    warn,
  };
}

const want = { type: 'want', threadId: 't-1' };

/** Today's day as the daily allowance writes it. */
function today(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${String(now.getFullYear())}-${month}-${String(now.getDate()).padStart(2, '0')}`;
}

beforeEach(() => {
  vi.useFakeTimers();
  editor.setting = true;
  editor.trusted = true;
});
afterEach(() => {
  vi.useRealTimers();
});

describe('registerNextPrompt', () => {
  it('announces a finished answer, then suggests to the panel that asks', async () => {
    const view = harness();
    await view.finish();
    expect(view.postExtra.mock.calls).toEqual([['next-prompt', { type: 'finished' }]]);
    expect(view.ask).not.toHaveBeenCalled();

    await view.send(want);

    expect(view.post).toHaveBeenCalledWith({
      type: 'extra',
      extra: 'next-prompt',
      payload: { type: 'suggestion', threadId: 't-1', text: 'Run the tests' },
    });
  });

  it("asks nothing once today's allowance of suggestions is used up", async () => {
    const view = harness();
    view.stored.set('clawAI.suggestNextPrompt.usage', { day: today(), count: 50 });
    await view.finish();

    await view.send(want);

    expect(view.ask).not.toHaveBeenCalled();
    expect(view.post).not.toHaveBeenCalled();
  });

  it('counts each suggestion it asks for against today', async () => {
    const view = harness();
    await view.finish();

    await view.send(want);

    expect(view.stored.get('clawAI.suggestNextPrompt.usage')).toEqual({ day: today(), count: 1 });
  });

  it('spends at most one question per finished answer', async () => {
    const view = harness();
    await view.finish();
    await view.send(want);
    await view.send(want);

    expect(view.ask).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['unset', undefined, true],
    ['off', false, true],
    ['not a boolean', 'yes', true],
    ['on in an untrusted workspace', true, false],
  ])('does nothing when the user setting is %s', async (_name, setting, trusted) => {
    editor.setting = setting;
    editor.trusted = trusted;
    const view = harness();
    await view.finish();
    await view.send(want);

    expect(view.postExtra).not.toHaveBeenCalled();
    expect(view.ask).not.toHaveBeenCalled();
  });

  it('never asks about a conversation that did not just finish', async () => {
    const view = harness();
    await view.send(want);
    await view.finish();
    await view.send({ type: 'want', threadId: 't-other' });

    expect(view.listMessages).not.toHaveBeenCalled();
    expect(view.ask).not.toHaveBeenCalled();
  });

  it('stays quiet when queued work starts right after the answer', async () => {
    const view = harness();
    view.update({ busy: true });
    view.update({ busy: false, history: history(4) });
    view.update({ busy: true });
    await vi.advanceTimersByTimeAsync(NEXT_PROMPT_SETTLE_MS * 2);

    expect(view.postExtra).not.toHaveBeenCalled();
  });

  it('clears the suggestion when the next request starts', async () => {
    const view = harness();
    await view.finish();
    view.update({ busy: true });

    expect(view.postExtra).toHaveBeenLastCalledWith('next-prompt', { type: 'clear' });
  });

  it.each([
    ['the user types', (view: ReturnType<typeof harness>) => view.send({ ...want, type: 'drop' })],
    [
      'new work starts',
      async (view: ReturnType<typeof harness>) => {
        view.update({ busy: true });
        await Promise.resolve();
      },
    ],
    [
      'the account changes',
      async (view: ReturnType<typeof harness>) => {
        view.update({ user: { id: 'u-2' } });
        await Promise.resolve();
      },
    ],
  ])('stops the question and drops a late answer when %s', async (_name, interrupt) => {
    const view = harness();
    await view.finish();
    let answer: (text: string) => void = () => undefined;
    view.ask.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          answer = resolve;
        }),
    );
    const asking = view.send(want);
    await vi.advanceTimersByTimeAsync(0);
    await interrupt(view);
    expect(view.ask.mock.calls[0]?.[1]?.aborted).toBe(true);
    answer('Too late');
    await asking;

    expect(view.post).not.toHaveBeenCalled();
    expect(view.warn).not.toHaveBeenCalled();
  });

  it('logs a failure without showing it, and tries again after the next answer', async () => {
    const view = harness();
    await view.finish();
    view.ask.mockRejectedValueOnce(new Error('offline'));
    await view.send(want);
    expect(view.post).not.toHaveBeenCalled();
    expect(view.warn).toHaveBeenCalledTimes(1);

    await view.finish();
    await view.send(want);
    expect(view.post).toHaveBeenCalledTimes(1);
  });

  it('stops asking for a while after a plan limit refusal', async () => {
    const view = harness();
    await view.finish();
    view.ask.mockRejectedValueOnce(
      Object.assign(new Error('refused'), { refusalCode: 'QUOTA_DAILY_EXCEEDED' }),
    );
    await view.send(want);
    await view.finish();
    await view.send(want);

    expect(view.ask).toHaveBeenCalledTimes(1);
  });

  it('ignores a malformed message and stops once disposed', async () => {
    const view = harness();
    await view.finish();
    await view.send({ ...want, prompt: 'mine' });
    for (const disposable of view.disposables) void disposable.dispose();
    await view.send(want);

    expect(view.ask).not.toHaveBeenCalled();
    expect(view.unsubscribe).toHaveBeenCalledTimes(1);
  });
});
