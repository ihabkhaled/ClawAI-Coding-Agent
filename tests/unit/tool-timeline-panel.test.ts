// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInThisContext } from 'node:vm';

import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

const row = (callId: string, state: string) => ({
  type: 'streamEvent',
  requestId: 'r1',
  event: {
    type: 'TOOL_ROW',
    callId,
    group: 'read',
    verb: 'Reading',
    subject: '<b>x</b>',
    title: 't',
    state,
    meta: '',
    reason: '',
  },
});

const post = (data: unknown): void => {
  window.dispatchEvent(new MessageEvent('message', { data }));
};

const rows = (): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>('.request-activity > li'),
];

beforeAll(() => {
  Object.assign(globalThis, { CSS: { escape: (text: string): string => text } });
  Object.assign(Element.prototype, { scrollIntoView: (): void => undefined });
  const source = readFileSync(resolve(process.cwd(), 'media/extras/tool-timeline.js'), 'utf8');
  // The webview script is not a module; run it as the panel's script tag would.
  const run = runInThisContext(`(function (window, document, CSS) {${source}\n})`) as (
    ...globals: unknown[]
  ) => void;
  run(window, document, (globalThis as unknown as { CSS: unknown }).CSS);
});

beforeEach(() => {
  document.body.innerHTML =
    '<article class="timeline-item" data-request-id="r1"><ol class="request-activity" hidden></ol></article>';
});

describe('tool timeline panel', () => {
  it('keeps one row per callId', () => {
    post(row('c1', 'running'));
    post(row('c1', 'done'));
    expect(rows()).toHaveLength(1);
  });

  it('renders the subject as text', () => {
    post(row('c2', 'running'));
    expect(rows()[0]?.querySelector('b')).toBeNull();
    expect(document.body.textContent).toContain('<b>x</b>');
  });

  it('stops running and waiting rows on error', () => {
    post(row('c3', 'running'));
    post(row('c4', 'waiting'));
    post({ type: 'error', requestId: 'r1' });
    expect(rows().map((li) => li.dataset.state)).toEqual(['stopped', 'stopped']);
  });

  it('keeps a clock on a finished row, so a quiet model turn after it shows', () => {
    post(row('c5', 'running'));
    post(row('c5', 'done'));
    expect(rows()[0]?.querySelector('.activity-clock')).not.toBeNull();
    expect(rows()[0]?.dataset.startedAt).toBeDefined();
  });

  it.each(['historyLoaded', 'accountReset'])('forgets its rows on %s', (type) => {
    post(row(`c6-${type}`, 'running'));
    post({ type });
    post(row(`c6-${type}`, 'done'));
    // A forgotten row is not updated: the call is drawn anew.
    expect(rows()).toHaveLength(2);
  });
});
