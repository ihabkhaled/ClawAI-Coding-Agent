import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({ l10n: { t: (message: string) => message } }));

import { webText } from '../../src/core/web-text';
import { AgentRunService } from '../../src/services/agent-run-service';
import { testRuntimeConfiguration } from '../helpers/runtime-configuration';

const plan = {
  summary: 'Write a file',
  files: [{ path: 'a.txt', operation: 'create', content: 'x' }],
};

async function editAfter(history: boolean | 'unknown') {
  webText.use(undefined);
  const asked: string[] = [];
  const holdsDuringReview: boolean[] = [];
  const session = {
    authorize: async (operation: string) => {
      asked.push(operation);
      return Promise.resolve(true);
    },
    isPlanMode: () => false,
    preparePrompt: (content: string) => content,
  };
  const read = vi.fn(async (_thread: string, _signal?: AbortSignal) => history);
  const service = new AgentRunService(
    {
      resolve: () => 'none',
      collect: async () => ({
        files: [],
        receipt: { included: [], excluded: [], totalBytes: 0, truncated: false },
      }),
      projectRules: async () => '',
    } as never,
    session,
    { send: async () => ({ threadId: 'thread-old', content: JSON.stringify(plan) }) } as never,
    {
      earlierOutsideText: read,
      previewAndApply: async (
        _plan: unknown,
        _signal: AbortSignal,
        reviewer: typeof session = session,
      ) => {
        holdsDuringReview.push(webText.holds('thread-old'));
        await reviewer.authorize('finalDiff');
        return { applied: true, previews: [] };
      },
    } as never,
  );
  await service.run(
    {
      configuration: testRuntimeConfiguration(),
      content: 'write a file named a.txt',
      contextMode: 'none',
      selection: { routingMode: 'AUTO' },
      signal: new AbortController().signal,
      threadId: 'thread-old',
    },
    { onEvent: () => undefined, onPhase: () => undefined, onThread: () => undefined },
  );
  return { asked, read, holdsDuringReview };
}

describe('an older-engine edit after an answer built from an app', () => {
  it('asks about the change, with the new engine off', async () => {
    const { asked } = await editAfter(true);

    expect(asked).toContain('webTextFinalDiff');
    expect(webText.holds('thread-old')).toBe(true);
  });

  it('asks this once when the history cannot be read', async () => {
    const { asked } = await editAfter('unknown');

    expect(asked).toContain('webTextFinalDiff');
    expect(webText.holds('thread-old')).toBe(false);
  });

  it('reviews as before when nothing outside is there', async () => {
    const { asked } = await editAfter(false);

    expect(asked).toContain('finalDiff');
  });
});
