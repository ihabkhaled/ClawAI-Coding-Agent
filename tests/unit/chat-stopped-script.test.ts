import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';

import { describe, expect, it } from 'vitest';

const CHAT = readFileSync(join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');

/** Runs the real `showStopped` from `media/chat.js` against one answer body. */
function stop(text: string, streamPlaceholder: 'true' | 'false'): string {
  const source = /^function showStopped\([\s\S]*?^\}/mu.exec(CHAT)?.[0];
  if (source === undefined) throw new Error('showStopped not found in chat.js');
  const body = { textContent: text, dataset: { streamPlaceholder }, closest: () => null };
  runInNewContext(`${source}\nshowStopped('request');`, {
    labels: { runCancelled: 'Run cancelled' },
    responseBodies: new Map([['request', body]]),
    streamStates: new Map([['request', {}]]),
    activityLists: new Map(),
  });
  return body.textContent;
}

describe('stopping a run', () => {
  it('keeps the answer text already streamed', () => {
    expect(stop('Half an answer', 'false')).toBe('Half an answer');
  });

  it('replaces the waiting line when no answer text arrived', () => {
    expect(stop('Connecting', 'true')).toBe('Run cancelled');
  });
});
