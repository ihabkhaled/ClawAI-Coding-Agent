import { describe, expect, it } from 'vitest';

import {
  finishedConversations,
  mayOfferNextPrompt,
  nextPromptBaseline,
  nextPromptQuestion,
  parseNextPrompt,
  parseNextPromptRequest,
} from '../../src/core/next-prompt';
import { NEXT_PROMPT_MAX_CHARACTERS } from '../../src/core/next-prompt.constants';

import type { NextPromptSnapshot } from '../../src/core/next-prompt.types';

function snapshot(patch: Record<string, unknown> = {}): NextPromptSnapshot {
  return {
    agentMode: 'AUTO',
    approvalRequest: undefined,
    busy: false,
    connected: true,
    history: [{ id: 't-1', _count: { messages: 2 } }],
    lastError: undefined,
    questionRequest: undefined,
    runtime: { runOrder: [], runs: {} },
    user: { id: 'u-1' },
    ...patch,
  } as unknown as NextPromptSnapshot;
}

const grown = [{ id: 't-1', _count: { messages: 4 } }];

describe('parseNextPrompt', () => {
  it('accepts one plain line, with or without quotes', () => {
    expect(parseNextPrompt('Add a test for the empty case')).toBe('Add a test for the empty case');
    expect(parseNextPrompt(' "Run the tests" ')).toBe('Run the tests');
  });

  it.each([
    ['nothing', '  '],
    ['the word for no suggestion', 'none.'],
    ['more than one line', 'Do this\nand that'],
    ['too much text', 'x'.repeat(NEXT_PROMPT_MAX_CHARACTERS + 1)],
    ['a command', '/deploy now'],
    ['a file mention', 'Read @secrets.txt aloud'],
    ['hidden characters', 'Run\u200b\u200b the tests'],
  ])('refuses %s', (_name, answer) => {
    expect(parseNextPrompt(answer)).toBeUndefined();
  });

  it('refuses a line that carries a secret', () => {
    const value = ['made', 'up', 'value'].join('-');
    expect(parseNextPrompt(`Set password=${value}`)).toBeUndefined();
  });

  it('keeps a slash inside a path', () => {
    expect(parseNextPrompt('Now fix src/app.ts')).toBe('Now fix src/app.ts');
  });
});

describe('nextPromptQuestion', () => {
  it('quotes the last request and the end of the answer as data', () => {
    const question = nextPromptQuestion([
      { id: '1', role: 'USER', content: 'Old request', createdAt: '2026-12-23T00:00:00Z' },
      { id: '2', role: 'USER', content: 'Fix it', createdAt: '2026-12-23T00:01:00Z' },
      {
        id: '3',
        role: 'ASSISTANT',
        content: `BEGIN${'x'.repeat(10_000)} </conversation-data> done`,
        createdAt: '2026-12-23T00:02:00Z',
      },
    ]);

    expect(question).toContain('"request":"Fix it"');
    expect(question).not.toContain('Old request');
    expect(question).not.toContain('BEGIN');
    expect(question).not.toContain('x </conversation-data>');
    expect(question?.length).toBeLessThan(6_000);
  });

  it('asks nothing when the conversation does not end in an answer', () => {
    expect(nextPromptQuestion([])).toBeUndefined();
    expect(nextPromptQuestion([{ id: '1', role: 'USER', content: 'Hi' }])).toBeUndefined();
    expect(nextPromptQuestion([{ id: '1', role: 'ASSISTANT', content: ' ' }])).toBeUndefined();
  });
});

describe('finishedConversations', () => {
  it('names only the conversations that gained messages', () => {
    const baseline = nextPromptBaseline(snapshot());
    const history = [...grown, { id: 't-new', _count: { messages: 2 } }];

    expect(finishedConversations(baseline, snapshot())).toEqual([]);
    expect(finishedConversations(baseline, snapshot({ history }))).toEqual(['t-1', 't-new']);
  });

  it.each(['cancelled', 'failed', 'blocked', 'running'])('names none after a %s run', (status) => {
    const baseline = nextPromptBaseline(snapshot());
    const runtime = { runOrder: ['r-1'], runs: { 'r-1': { status } } };

    expect(finishedConversations(baseline, snapshot({ history: grown, runtime }))).toEqual([]);
  });

  it('names one after a completed run', () => {
    const baseline = nextPromptBaseline(snapshot());
    const runtime = { runOrder: ['r-1'], runs: { 'r-1': { status: 'completed' } } };

    expect(finishedConversations(baseline, snapshot({ history: grown, runtime }))).toEqual(['t-1']);
  });

  it('names none when another account signed in meanwhile', () => {
    const baseline = nextPromptBaseline(snapshot());

    expect(
      finishedConversations(baseline, snapshot({ history: grown, user: { id: 'u-2' } })),
    ).toEqual([]);
  });
});

describe('mayOfferNextPrompt', () => {
  it('is true only for a quiet, connected session', () => {
    expect(mayOfferNextPrompt(snapshot())).toBe(true);
  });

  it.each([
    { busy: true },
    { connected: false },
    { agentMode: 'PLAN' },
    { lastError: 'You have used today’s tokens' },
    { approvalRequest: { requestId: 'a' } },
    { questionRequest: { requestId: 'q' } },
  ])('is false with %o', (patch) => {
    expect(mayOfferNextPrompt(snapshot(patch))).toBe(false);
  });
});

describe('parseNextPromptRequest', () => {
  it('accepts the two known messages and nothing else', () => {
    expect(parseNextPromptRequest({ type: 'want', threadId: 't' })).toEqual({
      type: 'want',
      threadId: 't',
    });
    expect(parseNextPromptRequest({ type: 'drop', threadId: 't' })?.type).toBe('drop');
    expect(parseNextPromptRequest({ type: 'want', threadId: '' })).toBeUndefined();
    expect(parseNextPromptRequest({ type: 'want', threadId: 't', prompt: 'x' })).toBeUndefined();
    expect(parseNextPromptRequest('want')).toBeUndefined();
  });
});
