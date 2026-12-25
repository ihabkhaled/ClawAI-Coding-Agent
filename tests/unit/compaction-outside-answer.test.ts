import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({ l10n: { t: (message: string) => message } }));

import { webText } from '../../src/core/web-text';
import { summarizeThread } from '../../src/services/conversation-compaction';

describe('a summary of a conversation whose answer used a connected app', () => {
  it('marks the conversation it is handed to', async () => {
    const backend = {
      listMessages: async () => [{ id: 'a', role: 'ASSISTANT', metadata: { pluginCalls: [{}] } }],
    };

    await summarizeThread(
      backend as never,
      { routingMode: 'AUTO' } as never,
      [],
      'old-thread',
      'summarize',
      undefined,
      async () => 'SUMMARY FROM AN APP ANSWER',
    );
    webText.receive('new-thread', 'Continue: SUMMARY FROM AN APP ANSWER');

    expect(webText.holds('new-thread')).toBe(true);
  });
});
