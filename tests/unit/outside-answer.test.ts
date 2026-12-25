import { describe, expect, it, vi } from 'vitest';

import { builtFromOutsideText } from '../../src/core/outside-answer';
import { backendOutsideAnswers } from '../../src/services/backend-outside-answers';

describe('an answer the server built from text the user did not write', () => {
  it.each([
    ['a connected app ran', { pluginCalls: [{ tool: 'jira.search' }] }],
    ['the run was marked', { outsideTextUsed: true }],
    ['it cites pages', { citations: ['https://example.com'] }],
    ['research was read', { researchTranscript: { steps: 1 } }],
    ['a vendor tool ran', { vendorTools: ['web_search'] }],
    ['search went first', { searchFirst: { applied: true } }],
    ['media was made', { mediaGenerations: [{ id: 'g1' }] }],
  ])('is recognised when %s', (_label, metadata) => {
    expect(builtFromOutsideText(metadata)).toBe(true);
  });

  it.each([
    undefined,
    null,
    {},
    { modelDisplayName: 'x' },
    { pluginCalls: [], outsideTextUsed: false, searchFirst: { applied: false } },
  ])('is not claimed for %o', (metadata) => {
    expect(builtFromOutsideText(metadata)).toBe(false);
  });
});

describe('asking the conversation', () => {
  const answers = (messages: unknown) => {
    const listMessages = vi.fn(async () => {
      if (messages instanceof Error) throw messages;
      return messages;
    });
    return backendOutsideAnswers(() => ({ listMessages }) as never)('thread-1');
  };

  it('looks at the answers, not at what the user wrote', async () => {
    const metadata = { outsideTextUsed: true };

    await expect(answers([{ role: 'USER', metadata }])).resolves.toBe(false);
    await expect(answers([{ role: 'ASSISTANT', metadata }])).resolves.toBe(true);
  });

  it('counts a conversation longer than what was read as holding outside text', async () => {
    const page = Array.from({ length: 100 }, () => ({ role: 'ASSISTANT', metadata: {} }));

    await expect(answers(page)).resolves.toBe(true);
    await expect(answers(page.slice(1))).resolves.toBe(false);
  });

  it('reads past a first page full of tool rows before it decides', async () => {
    const full = Array.from({ length: 100 }, (_, index) => ({
      id: `m${String(index)}`,
      role: 'TOOL',
      metadata: {},
    }));
    const listMessages = vi.fn(async (_thread: string, _limit: number, before?: string) =>
      before === undefined ? full : [{ id: 'old', role: 'ASSISTANT', metadata: {} }],
    );

    await expect(backendOutsideAnswers(() => ({ listMessages }) as never)('t')).resolves.toBe(
      false,
    );
    expect(listMessages).toHaveBeenLastCalledWith('t', 100, 'm99');
  });

  it('says a conversation that cannot be read is unknown, not holding', async () => {
    await expect(answers(new Error('offline'))).resolves.toBe('unknown');
  });

  it('stops reading when the user stops the run', async () => {
    const controller = new AbortController();
    const listMessages = vi.fn(async () => {
      controller.abort(new Error('Stopped'));
      return new Promise<never>(() => undefined);
    });
    const read = backendOutsideAnswers(() => ({ listMessages }));

    await expect(read('t', controller.signal)).rejects.toThrow('Stopped');
  });
});
