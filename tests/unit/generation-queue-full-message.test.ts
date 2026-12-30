import { describe, expect, it, vi } from 'vitest';

import { MAX_ATTACHMENT_TOTAL_BYTES } from '../../src/core/chat-attachment';
import { GenerationQueue } from '../../src/core/generation-queue';

describe('GenerationQueue and a full message', () => {
  it('accepts one message that carries as many attachment bytes as a message may', async () => {
    const queue = new GenerationQueue(() => undefined);
    const run = vi.fn(async () => undefined);

    await queue.enqueue({
      concurrencyKey: 'chat-a',
      id: 'full-message',
      kind: 'chat',
      modelLabel: 'Claude Sonnet',
      prompt: 'Read these',
      retainedBytes: MAX_ATTACHMENT_TOTAL_BYTES,
      run,
    });

    expect(run).toHaveBeenCalledOnce();
  });
});
