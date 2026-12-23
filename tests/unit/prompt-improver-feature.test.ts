import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  offer: vi.fn((_error: unknown) => false),
  workspace: { isTrusted: true },
}));

vi.mock('vscode', () => ({
  l10n: { t: (message: string) => message },
  workspace: mocks.workspace,
}));
vi.mock('../../src/services/command-failure-notice', () => ({ offerAccountAction: mocks.offer }));
vi.mock('../../src/backend/backend-error-message', () => ({
  agentOperationErrorMessage: (error: Error) => error.message,
}));

import { registerPromptImprover } from '../../src/services/features/prompt-improver-feature';

import type { ChatExtraHandler } from '../../src/webview/chat-extras.types';

const FIRST = '3f0c1a52-6d1e-4b7a-9c55-0a4b8a1f2e01';
const SECOND = '3f0c1a52-6d1e-4b7a-9c55-0a4b8a1f2e02';

type Ask = (input: { title: string; prompt: string }, signal?: AbortSignal) => Promise<string>;

/** Answers inside the tags the question asked for. */
function rewriteAs(text: string): Ask {
  return async ({ prompt }) => {
    const boundary = /<message-([\w-]+)>/u.exec(prompt)?.[1] ?? '';
    return `<rewrite-${boundary}>${text}</rewrite-${boundary}>`;
  };
}

/** Never answers; only a stop ends it, as in the real helper. */
const waitForStop: Ask = (_input, signal) =>
  new Promise((_resolve, reject) => {
    signal?.addEventListener('abort', () => {
      reject(new Error('aborted'));
    });
  });

function harness(answer: Ask) {
  const ask = vi.fn(answer);
  const runAgent = vi.fn();
  const warn = vi.fn();
  const replies: unknown[] = [];
  let handler: ChatExtraHandler = async () => undefined;
  const disposables = registerPromptImprover({
    chatView: {
      extras: {
        on: (_id: string, registered: ChatExtraHandler) => {
          handler = registered;
          return { dispose: () => undefined };
        },
      },
    },
    coordinator: { runAgent },
    logger: { warn },
    models: { ask },
  } as never);
  const send = (payload: unknown, sessionId = 'session-1') =>
    handler(payload, {
      sessionId,
      reply: async (reply) => {
        replies.push(reply);
      },
    });
  const improve = (draft: string, requestId = FIRST, sessionId = 'session-1') =>
    send({ type: 'improve', requestId, draft }, sessionId);
  const dispose = (): void => {
    for (const disposable of disposables) disposable.dispose();
  };
  return { ask, dispose, improve, replies, runAgent, send, warn };
}

describe('registerPromptImprover', () => {
  beforeEach(() => {
    mocks.offer.mockClear();
    mocks.workspace.isTrusted = true;
  });

  it('answers the panel that asked and starts no run', async () => {
    const test = harness(rewriteAs('Find why login fails and fix it.'));
    await test.improve('fix login');
    expect(test.replies).toEqual([
      { type: 'improved', requestId: FIRST, text: 'Find why login fails and fix it.' },
    ]);
    expect(test.ask).toHaveBeenCalledTimes(1);
    expect(test.runAgent).not.toHaveBeenCalled();
  });

  it.each([
    ['fix @src/a.ts', 'Fix the file.', 'The rewrite changed a file'],
    ['fix login', 'fix login', 'Your message is already clear'],
    ['fix login', '', 'The model did not return a usable rewrite'],
  ])('keeps %j when the model answers %j', async (draft, rewrite, reason) => {
    const test = harness(rewriteAs(rewrite));
    await test.improve(draft);
    expect(test.replies).toEqual([
      { type: 'kept', requestId: FIRST, message: expect.stringContaining(reason) },
    ]);
  });

  it.each(['/review', '   '])('spends nothing on %j', async (draft) => {
    const test = harness(rewriteAs('x'));
    await test.improve(draft);
    expect(test.replies).toMatchObject([{ type: 'kept' }]);
    expect(test.ask).not.toHaveBeenCalled();
  });

  it('spends nothing in an untrusted workspace', async () => {
    mocks.workspace.isTrusted = false;
    const test = harness(rewriteAs('x'));
    await test.improve('fix login');
    expect(test.replies).toMatchObject([
      { type: 'kept', message: 'Improving a prompt needs a trusted workspace.' },
    ]);
    expect(test.ask).not.toHaveBeenCalled();
  });

  it('reports a failure and offers the account action for it', async () => {
    const failure = new Error('No allowance left');
    const test = harness(async () => {
      throw failure;
    });
    await test.improve('fix login');
    expect(test.replies).toEqual([
      { type: 'kept', requestId: FIRST, message: 'No allowance left' },
    ]);
    expect(mocks.offer).toHaveBeenCalledWith(failure);
  });

  it('stops the question on cancel and says nothing more', async () => {
    const test = harness(waitForStop);
    const asked = test.improve('fix login');
    await test.send({ type: 'cancel', requestId: SECOND });
    expect(test.ask.mock.calls[0]?.[1]?.aborted).toBe(false);
    await test.send({ type: 'cancel', requestId: FIRST }, 'session-2');
    expect(test.ask.mock.calls[0]?.[1]?.aborted).toBe(false);
    await test.send({ type: 'cancel', requestId: FIRST });
    await asked;
    expect(test.ask.mock.calls[0]?.[1]?.aborted).toBe(true);
    expect(test.replies).toEqual([]);
    expect(mocks.offer).not.toHaveBeenCalled();
  });

  it('replaces an older question of the same panel only', async () => {
    const test = harness(waitForStop);
    const asked = [
      test.improve('fix login'),
      test.improve('fix logout', SECOND),
      test.improve('fix login', FIRST, 'session-2'),
    ];
    expect(test.ask.mock.calls.map((call) => call[1]?.aborted)).toEqual([true, false, false]);
    test.dispose();
    await Promise.all(asked);
    expect(test.ask.mock.calls.every((call) => call[1]?.aborted === true)).toBe(true);
    expect(test.replies).toEqual([]);
  });

  it.each([
    null,
    { type: 'improve', requestId: 'x', draft: 'fix login' },
    { type: 'improve', requestId: FIRST, draft: 'a'.repeat(20_001) },
    { type: 'improve', requestId: FIRST, draft: 'fix login', modelKey: 'other' },
    { type: 'send', requestId: FIRST },
  ])('ignores an invalid message', async (payload) => {
    const test = harness(rewriteAs('x'));
    await test.send(payload);
    expect(test.ask).not.toHaveBeenCalled();
    expect(test.replies).toEqual([]);
    expect(test.warn).toHaveBeenCalledTimes(1);
  });
});
