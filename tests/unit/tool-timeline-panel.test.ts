// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInThisContext } from 'node:vm';

import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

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

const rows = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('li.tool-row')];
const items = (): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>('.request-activity > li'),
];
const groups = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('.tool-group')];
const isOpen = (group: HTMLElement | undefined): boolean =>
  group?.querySelector('details')?.open === true;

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
  it('does not pull a reader who scrolled up back down', () => {
    const scrolled = vi.fn();
    Object.assign(Element.prototype, { scrollIntoView: scrolled });
    Object.assign(window, { clawExtras: { following: () => false } });
    post(row('s1', 'running'));
    expect(scrolled).not.toHaveBeenCalled();
    Object.assign(window, { clawExtras: { following: () => true } });
    post(row('s2', 'running'));
    expect(scrolled).toHaveBeenCalledTimes(1);
    Object.assign(window, { clawExtras: undefined });
  });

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

  const note = (turnId: string, text: string) => ({
    type: 'streamEvent',
    requestId: 'r1',
    event: { type: 'TOOL_NOTE', turnId, text },
  });

  it('puts a note between the rows, once per turn, as text', () => {
    post(row('n1', 'done'));
    post(note('t1', '<img src=x onerror=alert(1)>'));
    post(note('t1', '<img src=x onerror=alert(1)>'));
    post(row('n2', 'running'));

    expect(items().map((li) => li.classList.contains('tool-note'))).toEqual([false, true, false]);
    expect(items()[1]?.textContent).toBe('<img src=x onerror=alert(1)>');
    expect(items()[1]?.querySelector('img')).toBeNull();
    expect(items()[1]?.getAttribute('dir')).toBe('auto');
  });

  it('shows one call without a header and folds several when the run moves on', () => {
    post(row('g1', 'done'));
    expect(groups()[0]?.querySelector('summary')?.hidden).toBe(true);
    expect(isOpen(groups()[0])).toBe(true);
    post(row('g2', 'done'));
    expect(groups()).toHaveLength(1);
    expect(groups()[0]?.querySelector('summary')?.hidden).toBe(false);

    post({ type: 'streamEvent', requestId: 'r1', event: { type: 'CONTENT_DELTA', delta: 'a' } });

    expect(isOpen(groups()[0])).toBe(false);
    post(row('g3', 'running'));
    expect(groups()).toHaveLength(2);
  });

  it('shows the last three rows of a live group and the rest on request', () => {
    ['e1', 'e2', 'e3', 'e4', 'e5'].forEach((id) => {
      post(row(id, 'done'));
    });
    expect(rows().map((li) => li.hidden)).toEqual([true, true, false, false, false]);

    document.querySelector<HTMLButtonElement>('.tool-group-earlier')?.click();

    expect(rows().some((li) => li.hidden)).toBe(false);
  });

  it('keeps a failed group open until a later call recovers it', () => {
    post(row('f1', 'failed'));
    post(row('f2', 'done'));
    post({ type: 'result', requestId: 'r1' });
    expect(isOpen(groups()[0])).toBe(false);

    document.body.innerHTML =
      '<article class="timeline-item" data-request-id="r1"><ol class="request-activity"></ol></article>';
    const other = row('f4', 'done');
    post(row('f3', 'failed'));
    post({ ...other, event: { ...other.event, title: 'another' } });
    post({ type: 'result', requestId: 'r1' });
    expect(isOpen(groups()[0])).toBe(true);
  });

  it.each(['historyLoaded', 'accountReset'])('forgets its rows on %s', (type) => {
    post(row(`c6-${type}`, 'running'));
    post({ type });
    post(row(`c6-${type}`, 'done'));
    // A forgotten row is not updated: the call is drawn anew.
    expect(rows()).toHaveLength(2);
  });
});
