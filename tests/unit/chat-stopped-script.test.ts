import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';

import { describe, expect, it } from 'vitest';

const CHAT = readFileSync(join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');

/** Runs the real `showStopped` from `media/chat.js` against one answer body. */
function stop(text: string, streamPlaceholder: 'true' | 'false', drawn: string[] = []): string {
  const source = /^function showStopped\([\s\S]*?^\}/mu.exec(CHAT)?.[0];
  if (source === undefined) throw new Error('showStopped not found in chat.js');
  const body = { textContent: text, dataset: { streamPlaceholder }, closest: () => null };
  runInNewContext(`${source}\nshowStopped('request');`, {
    labels: { runCancelled: 'Run cancelled' },
    responseBodies: new Map([['request', body]]),
    streamStates: new Map([['request', {}]]),
    activityLists: new Map(),
    compareRuns: new Map([
      ['request', { cards: new Map([['a', { content: { textContent: 'Lane' } }]]) }],
    ]),
    drawFinishedAnswer: (answer: { textContent: string }) => drawn.push(answer.textContent),
  });
  return body.textContent;
}

describe('stopping a run', () => {
  it('keeps the answer text already streamed, and draws it', () => {
    const drawn: string[] = [];
    expect(stop('Half an answer', 'false', drawn)).toBe('Half an answer');
    expect(drawn).toEqual(['Half an answer', 'Lane']);
  });

  it('replaces the waiting line when no answer text arrived', () => {
    expect(stop('Connecting', 'true')).toBe('Run cancelled');
  });
});
