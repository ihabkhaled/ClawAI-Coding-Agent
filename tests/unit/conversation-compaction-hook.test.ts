import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({ l10n: { t: (message: string) => message } }));

import { summarizeThread } from '../../src/services/conversation-compaction';

import type { BackendClient } from '../../src/backend/backend-client';
import type { RuntimeConfiguration } from '../../src/services/configuration-service';

const configuration = { routingMode: 'AUTO', selectedModel: '' } as unknown as RuntimeConfiguration;

const answerStream = () =>
  new Response(
    [{ type: 'content_delta', delta: 'summary' }, { type: 'done' }]
      .map((event) => `data: ${JSON.stringify(event)}\n\n`)
      .join(''),
  );

function harness() {
  const order: string[] = [];
  const backend = {
    sendMessage: vi.fn(async () => {
      order.push('summarize');
      // The server answers with the stored question, not the reply.
      return { id: 'message-1', content: 'Summarize' };
    }),
    openStream: vi.fn(async () => answerStream()),
  } as unknown as BackendClient;
  const emit = vi.fn(async () => {
    order.push('hook');
    return { blocked: false, reason: 'passed' } as const;
  });
  return { order, backend, emit };
}

describe('before-compaction hooks', () => {
  it('run before the summary, with the conversation size and nothing else', async () => {
    const { order, backend, emit } = harness();
    const history = [{ id: 'thread-1', title: 'Private title', _count: { messages: 42 } }];

    await expect(
      summarizeThread(backend, configuration, [], 'thread-1', 'Summarize', {
        hooks: { emit },
        history,
      }),
    ).resolves.toBe('summary');

    expect(order).toEqual(['hook', 'summarize']);
    expect(emit).toHaveBeenCalledWith({ event: 'before-compaction', messageCount: 42 });
  });

  it('leaves the size out when the history does not know the conversation', async () => {
    const { backend, emit } = harness();

    await summarizeThread(backend, configuration, [], 'thread-1', 'Summarize', {
      hooks: { emit },
      history: [],
    });

    expect(emit).toHaveBeenCalledWith({ event: 'before-compaction' });
  });

  it('cannot stop the summary by failing', async () => {
    const { backend, emit } = harness();
    emit.mockRejectedValueOnce(new Error('hook down'));

    await expect(
      summarizeThread(backend, configuration, [], 'thread-1', 'Summarize', {
        hooks: { emit },
        history: [],
      }),
    ).resolves.toBe('summary');
  });
});
