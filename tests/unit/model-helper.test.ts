import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...args: string[]) =>
      message.replace(/\{(\d)\}/gu, (_match, index: string) => args[Number(index)] ?? ''),
  },
}));

import { zeroRetentionPosture } from '../../src/core/zero-retention-posture';
import { ZERO_RETENTION_OFF } from '../../src/core/zero-retention.constants';
import { createModelHelper } from '../../src/services/model-helper';
import { MODEL_HELPER_PROMPT_LIMIT } from '../../src/services/model-helper.constants';

const MODEL = { key: 'OPENAI:gpt-x', provider: 'OPENAI', model: 'gpt-x' };

function streamOf(events: readonly Record<string, unknown>[]): Response {
  const payload = events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('');
  return new Response(payload);
}

function client(events: readonly Record<string, unknown>[] = answer('the answer')) {
  let threads = 0;
  return {
    createThread: vi.fn(async (_input: Record<string, unknown>) => {
      threads += 1;
      return { id: `thread-${String(threads)}` };
    }),
    updateThread: vi.fn(async () => ({ id: 'thread-1' })),
    openStream: vi.fn(async (_threadId: string, _signal?: AbortSignal) => streamOf(events)),
    // The backend answers the POST with the stored question, never with the reply.
    sendMessage: vi.fn(async (input: Record<string, unknown>, _signal?: AbortSignal) => ({
      id: 'message-1',
      content: input.content,
    })),
    cancelStream: vi.fn(async () => undefined),
  };
}

function answer(text: string): Record<string, unknown>[] {
  return [{ type: 'content_delta', delta: text }, { type: 'done' }];
}

function helper(backend: ReturnType<typeof client>, snapshot: Record<string, unknown> = {}) {
  const state = {
    snapshot: {
      connected: true,
      routingMode: 'AUTO',
      selectedModel: '',
      models: [MODEL],
      ...snapshot,
    },
  };
  return createModelHelper(() => backend as never, state as never);
}

const question = { title: 'Review helper', prompt: 'What is wrong here?' };

afterEach(() => {
  zeroRetentionPosture.set(ZERO_RETENTION_OFF);
});

describe('createModelHelper', () => {
  it('returns the streamed answer, not the echoed question', async () => {
    const backend = client();

    await expect(helper(backend).ask(question)).resolves.toBe('the answer');
    expect(backend.sendMessage.mock.calls[0]?.[0]).toMatchObject({
      threadId: 'thread-1',
      content: 'What is wrong here?',
      routingMode: 'AUTO',
    });
  });

  it('opens a fresh thread per call and archives it before asking', async () => {
    const backend = client();
    const models = helper(backend);

    await models.ask(question);
    await models.ask(question);

    expect(backend.createThread).toHaveBeenCalledTimes(2);
    expect(backend.updateThread).toHaveBeenNthCalledWith(1, 'thread-1', { isArchived: true });
    expect(backend.updateThread).toHaveBeenNthCalledWith(2, 'thread-2', { isArchived: true });
    expect(backend.updateThread.mock.invocationCallOrder[0]).toBeLessThan(
      backend.sendMessage.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it('pins the requested catalogue model', async () => {
    const backend = client();

    await helper(backend).ask({ ...question, modelKey: MODEL.key });

    expect(backend.sendMessage.mock.calls[0]?.[0]).toMatchObject({
      routingMode: 'MANUAL_MODEL',
      provider: 'OPENAI',
      model: 'gpt-x',
    });
  });

  it("uses the user's selected model when none is requested", async () => {
    const backend = client();

    await helper(backend, { routingMode: 'MANUAL_MODEL', selectedModel: MODEL.key }).ask(question);

    expect(backend.sendMessage.mock.calls[0]?.[0]).toMatchObject({ model: 'gpt-x' });
  });

  it('falls back to AUTO when the saved model has left the catalogue', async () => {
    const backend = client();

    await helper(backend, { routingMode: 'MANUAL_MODEL', selectedModel: 'GONE:x' }).ask(question);

    expect(backend.sendMessage.mock.calls[0]?.[0]).toMatchObject({ routingMode: 'AUTO' });
  });

  it('refuses an unknown requested model instead of using another one', async () => {
    const backend = client();

    await expect(helper(backend).ask({ ...question, modelKey: 'NOPE:x' })).rejects.toThrow(
      'not available',
    );
    expect(backend.createThread).not.toHaveBeenCalled();
  });

  it.each([
    ['signed out', { connected: false }, question.prompt, 'Sign in to ClawAI'],
    ['an empty prompt', {}, '   ', 'is empty'],
    ['an oversized prompt', {}, 'x'.repeat(MODEL_HELPER_PROMPT_LIMIT + 1), 'too long'],
  ])('refuses %s before any request', async (_name, snapshot, prompt, message) => {
    const backend = client();

    await expect(helper(backend, snapshot).ask({ ...question, prompt })).rejects.toThrow(message);
    expect(backend.createThread).not.toHaveBeenCalled();
  });

  it('sends nothing when the signal is already aborted', async () => {
    const backend = client();

    await expect(helper(backend).ask(question, AbortSignal.abort())).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(backend.createThread).not.toHaveBeenCalled();
  });

  it('stops the generation on the server when the caller aborts midway', async () => {
    const backend = client();
    const controller = new AbortController();
    backend.sendMessage.mockImplementation(async () => {
      controller.abort();
      throw new Error('fetch failed');
    });

    await expect(helper(backend).ask(question, controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(backend.cancelStream).toHaveBeenCalledWith('thread-1');
  });

  it('gives the thread a neutral title under zero data retention', async () => {
    zeroRetentionPosture.set({ active: true, source: 'setting' });
    const backend = client();

    await helper(backend).ask({ ...question, title: 'Fix src/payroll.ts' });

    expect(backend.createThread.mock.calls[0]?.[0]).toMatchObject({ title: 'Private chat' });
  });

  it('reports an empty answer as a failure', async () => {
    await expect(helper(client([{ type: 'done' }])).ask(question)).rejects.toThrow('empty answer');
  });

  it('keeps the code of a plan refusal so the upgrade notice still works', async () => {
    const backend = client();
    const refusal = Object.assign(new Error('Daily limit'), {
      refusalCode: 'QUOTA_DAILY_EXCEEDED',
    });
    backend.sendMessage.mockRejectedValue(refusal);

    await expect(helper(backend).ask(question)).rejects.toBe(refusal);
  });
});
