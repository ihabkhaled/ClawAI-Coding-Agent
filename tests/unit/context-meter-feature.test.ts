import { beforeEach, describe, expect, it, vi } from 'vitest';

const vscodeMock = vi.hoisted(() => ({ showInformationMessage: vi.fn() }));
vi.mock('vscode', () => ({
  l10n: { t: (message: string) => message },
  window: { showInformationMessage: vscodeMock.showInformationMessage },
}));

import { registerContextMeter } from '../../src/services/features/context-meter-feature';
import { ChatExtraRouter } from '../../src/webview/chat-extras';

import type { FeatureHost } from '../../src/services/feature-host.types';

function harness(snapshot: Record<string, unknown> = {}, openThreads: readonly string[] = []) {
  const extras = new ChatExtraRouter();
  const compact = vi.fn(async (_threadId?: string): Promise<void> => undefined);
  const host = {
    chatView: { extras, holdsThread: (id: string) => openThreads.includes(id) },
    coordinator: { commands: { compactConversationUnattended: compact } },
    state: {
      snapshot: {
        busy: false,
        history: [{ id: 't-1' }],
        models: [],
        routingMode: 'AUTO',
        selectedModel: '',
        ...snapshot,
      },
    },
  } as unknown as FeatureHost;
  const disposables = registerContextMeter(host);
  const post = vi.fn(async (_message: unknown) => true);
  const send = (payload: unknown) =>
    extras.handle({ type: 'extra', extra: 'context-meter', payload }, 'panel-1', post);
  return { compact, disposables, post, send };
}

const ended = { type: 'extra', extra: 'context-meter', payload: { type: 'compactEnded' } };

beforeEach(() => {
  vscodeMock.showInformationMessage.mockReset();
});

describe('registerContextMeter', () => {
  it('answers a measurement in the panel that asked', async () => {
    const { post, send } = harness();
    await send({
      type: 'measure',
      threadId: 't-1',
      usedTokens: 10,
      messageBytes: 4,
      answerBytes: 4,
    });
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0]?.[0]).toMatchObject({
      extra: 'context-meter',
      payload: { type: 'reading', threadId: 't-1', usedTokens: 10, state: 'unknown' },
    });
  });

  it('summarizes exactly the conversation named, once', async () => {
    const { compact, post, send } = harness();
    await send({ type: 'compact', threadId: 't-1' });
    expect(compact.mock.calls).toEqual([['t-1']]);
    expect(post).toHaveBeenCalledWith(ended);
  });

  it('summarizes a conversation open in a panel but not yet in the history', async () => {
    const { compact, send } = harness({ history: [] }, ['t-new']);
    await send({ type: 'compact', threadId: 't-new' });
    expect(compact).toHaveBeenCalledWith('t-new');
  });

  it('refuses while an answer is being written, and says so', async () => {
    const { compact, post, send } = harness({ busy: true });
    await send({ type: 'compact', threadId: 't-1' });
    expect(compact).not.toHaveBeenCalled();
    expect(vscodeMock.showInformationMessage).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith(ended);
  });

  it('frees the button even when summarizing fails, and lets the error surface', async () => {
    const { compact, post, send } = harness();
    compact.mockRejectedValueOnce(new Error('offline'));
    await expect(send({ type: 'compact', threadId: 't-1' })).rejects.toThrow('offline');
    expect(post).toHaveBeenCalledWith(ended);
  });

  it('never summarizes a conversation this window does not know', async () => {
    const { compact, send } = harness();
    await send({ type: 'compact', threadId: 'someone-elses' });
    expect(compact).not.toHaveBeenCalled();
  });

  it('ignores a malformed message', async () => {
    const { compact, post, send } = harness();
    await send({ type: 'compact', threadId: 't-1', force: true });
    await send('measure');
    expect(compact).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
  });

  it('stops listening once disposed', async () => {
    const { disposables, post, send } = harness();
    for (const disposable of disposables) void disposable.dispose();
    await send({ type: 'measure', threadId: null, usedTokens: 1, messageBytes: 0, answerBytes: 0 });
    expect(post).not.toHaveBeenCalled();
  });
});
