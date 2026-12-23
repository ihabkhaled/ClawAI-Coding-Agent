import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({ l10n: { t: (message: string) => message } }));

import { backendAdvisor } from '../../src/services/backend-advisor';

import type { BackendClient } from '../../src/backend/backend-client';
import type { AdvisorSelection } from '../../src/core/advisor.types';
import type { ExtensionState } from '../../src/core/extension-state';

const advisor = {
  provider: 'GEMINI',
  model: 'advisor-model',
  displayName: 'Advisor',
} as unknown as AdvisorSelection;

const state = {
  snapshot: { models: [], routingMode: 'AUTO', selectedModel: '' },
} as unknown as ExtensionState;

function advisorAnswering(events: Record<string, unknown>[]) {
  const payload = events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('');
  const client = {
    createThread: vi.fn(async () => ({ id: 'thread-1' })),
    openStream: vi.fn(async () => new Response(payload)),
    // The server answers with the stored question, not the reply.
    sendMessage: vi.fn(async () => ({ id: 'message-1', content: 'Which design?' })),
  } as unknown as BackendClient;
  return backendAdvisor(() => client, state);
}

describe('backendAdvisor', () => {
  it('returns what the model streamed, never the question the POST echoes', async () => {
    const port = advisorAnswering([
      { type: 'content_delta', delta: 'The second one.' },
      { type: 'done' },
    ]);

    await expect(port.consult(advisor, 'Which design?')).resolves.toBe('The second one.');
  });

  it('refuses an empty answer', async () => {
    const port = advisorAnswering([{ type: 'done' }]);

    await expect(port.consult(advisor, 'Which design?')).rejects.toThrow(/empty answer/u);
  });
});
