// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInThisContext } from 'node:vm';

import { describe, expect, it, vi } from 'vitest';

import { renderChatNavigationMarkup } from '../../src/webview/chat-navigation-markup';

const posted = vi.fn();
const noticed = vi.fn();
const source = '**Done**: see `a.txt`.';
let answer: (payload: unknown) => void = () => undefined;

const sent = (type: string) =>
  posted.mock.calls
    .map((call) => call[1] as { type: string; text?: string; requestId?: string })
    .filter((payload) => payload.type === type);

describe('bookmarking an answer that was just written', () => {
  it('asks for it by its source, and shows a notice when it is not saved', async () => {
    document.body.innerHTML = [
      renderChatNavigationMarkup((message) => message),
      '<section id="conversation"><article class="message message-assistant">',
      '<div class="message-card"><div class="message-body" data-stream-placeholder="false">Done: see a.txt.</div>',
      '<div class="message-actions"></div></div></article></section>',
      '<textarea id="prompt"></textarea>',
    ].join('');
    Object.assign(window, {
      clawExtras: {
        post: posted,
        on: (_extra: string, listener: (payload: unknown) => void) => {
          answer = listener;
        },
        threadId: () => 'thread-1',
        answerSource: () => source,
        notice: noticed,
      },
    });
    const script = readFileSync(resolve(process.cwd(), 'media/extras/chat-navigation.js'), 'utf8');
    const run = runInThisContext(`(function (window, document) {${script}\n})`) as (
      ...globals: unknown[]
    ) => void;
    run(window, document);

    // The buttons are added once the transcript has settled.
    const star = await vi.waitFor(() => {
      const found = document.querySelector<HTMLButtonElement>('[data-nav-bookmark]');
      if (found === null) throw new Error('no star yet');
      return found;
    });
    star.click();
    const [identify] = sent('identify');
    expect(identify?.text).toBe(source);

    answer({ type: 'identified', requestId: identify?.requestId, messageId: null });
    expect(noticed).toHaveBeenCalledWith('This answer is not saved yet. Try again in a moment.');
  });
});
