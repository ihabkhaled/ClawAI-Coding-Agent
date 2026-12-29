// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInThisContext } from 'node:vm';

import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const posted = vi.fn();
let reply: (payload: unknown) => void = () => undefined;

const post = (data: unknown): void => {
  window.dispatchEvent(new MessageEvent('message', { data }));
};

const running = (id: string, kind = 'agent') => ({
  type: 'state',
  state: { generationQueue: { active: [{ id, kind, startedAt: Date.now() - 134_000 }] } },
});

const card = (id: string): string =>
  `<article class="message-assistant" data-request-id="${id}"><div class="message-card"><div class="message-body">ok</div><section class="change-receipt"></section><div class="message-actions"></div></div></article>`;

const answer = (requestId: string) => ({
  requestId,
  files: [{ path: '<b>a</b>.ts', added: 3, removed: 1 }, { path: 'logo.png' }],
  added: 3,
  removed: 1,
  run: `run-of-${requestId}`,
});

beforeAll(() => {
  Object.assign(globalThis, { CSS: { escape: (text: string): string => text } });
  Object.assign(Element.prototype, { scrollIntoView: (): void => undefined });
  Object.assign(window, {
    clawExtras: {
      post: posted,
      on: (_id: string, listener: (payload: unknown) => void) => {
        reply = listener;
      },
    },
  });
  document.body.innerHTML =
    '<div id="turnSummaryLabels" data-worked="Worked for {0}" data-minutes="{0}m {1}s" data-one-file="1 file changed" data-files="{0} files changed" data-review="Review" data-undo="Undo changes"></div>';
  const source = readFileSync(resolve(process.cwd(), 'media/extras/turn-summary.js'), 'utf8');
  const run = runInThisContext(`(function (window, document, CSS) {${source}\n})`) as (
    ...globals: unknown[]
  ) => void;
  run(window, document, (globalThis as unknown as { CSS: unknown }).CSS);
});

beforeEach(() => {
  posted.mockClear();
  document.body.innerHTML = card('r1') + card('r2');
});

const find = (selector: string): Element[] => [...document.querySelectorAll(selector)];

describe('turn summary panel', () => {
  it('shows how long the turn took and asks for its files', () => {
    post(running('r1'));
    post({ type: 'result', requestId: 'r1' });

    expect(find('.turn-worked').map((node) => node.textContent)).toEqual(['Worked for 2m 14s']);
    expect(posted).toHaveBeenCalledWith('turn-summary', { action: 'summary', requestId: 'r1' });
  });

  it('adds nothing for a turn it never saw run, or a comparison', () => {
    post(running('r2', 'compare'));
    post({ type: 'result', requestId: 'r2' });

    expect(find('.turn-worked')).toHaveLength(0);
    expect(posted).not.toHaveBeenCalled();
  });

  it('draws the box as text, replaces the receipt and keeps buttons on the newest box only', () => {
    reply(answer('r1'));
    reply(answer('r2'));

    expect(find('.turn-files')).toHaveLength(2);
    expect(find('.change-receipt')).toHaveLength(0);
    expect(find('b')).toHaveLength(0);
    expect(find('.turn-files-actions')).toHaveLength(1);
    expect(find('.turn-files-header')[0]?.textContent).toBe('2 files changed+3−1');

    (find('.turn-review')[0] as HTMLButtonElement).click();
    expect(posted).toHaveBeenCalledWith('turn-summary', { action: 'review' });
  });

  it("names the box's own run when undoing", () => {
    reply(answer('r1'));
    (find('.turn-undo')[0] as HTMLButtonElement).click();

    expect(posted).toHaveBeenCalledWith('turn-summary', { action: 'undo', run: 'run-of-r1' });
  });

  it('draws no box for a run without files', () => {
    reply({ requestId: 'r1', files: [], added: 0, removed: 0 });

    expect(find('.turn-files')).toHaveLength(0);
  });
});
