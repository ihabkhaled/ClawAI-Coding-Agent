// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInThisContext } from 'node:vm';

import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const posted = vi.fn();
const stopped = vi.fn();

const post = (data: unknown): void => {
  window.dispatchEvent(new MessageEvent('message', { data }));
};
const event = (requestId: string, fields: object): void => {
  post({ type: 'streamEvent', requestId, event: fields });
};
const press = (target: Element = document.body, init: KeyboardEventInit = {}): boolean =>
  target.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...init }),
  );

const card = (id: string): string =>
  `<div class="timeline-item" data-request-id="${id}"><div><ol class="request-activity"><li class="tool-row" data-call-id="c"><div class="activity-copy"></div></li></ol><div class="message-actions"></div></div></div>`;

beforeAll(() => {
  Object.assign(globalThis, { CSS: { escape: (text: string): string => text } });
  Object.assign(Element.prototype, { scrollIntoView: (): void => undefined });
  Object.assign(window, { clawExtras: { post: posted, stop: stopped } });
  for (const name of ['tool-detail', 'tool-live']) {
    const source = readFileSync(resolve(process.cwd(), `media/extras/${name}.js`), 'utf8');
    const run = runInThisContext(`(function (window, document, CSS) {${source}\n})`) as (
      ...globals: unknown[]
    ) => void;
    run(window, document, (globalThis as unknown as { CSS: unknown }).CSS);
  }
});

beforeEach(() => {
  post({ type: 'historyLoaded' });
  posted.mockClear();
  stopped.mockClear();
  document.body.innerHTML = [
    '<div id="toolDetailLabels" data-all="Show all {0} lines" data-diff="Open diff" data-revert="Revert"></div>',
    '<div id="toolLiveLabels" data-working="Working {0}" data-stop="Esc to stop"></div>',
    card('r1'),
    card('r2'),
  ].join('');
});

const find = (selector: string): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>(selector),
];

describe('Esc on a working run', () => {
  it('stops from an empty message box, and leaves a typed message alone', () => {
    const box = document.createElement('textarea');
    box.id = 'prompt';
    document.body.append(box);
    event('r1', { type: 'TOOL_LIVE' });
    box.focus();

    box.value = 'half a sentence';
    expect(press(box)).toBe(true);
    expect(stopped).not.toHaveBeenCalled();

    box.value = '';
    expect(press(box)).toBe(false);
    expect(stopped.mock.calls).toEqual([['r1']]);
  });

  it('stops the one run on screen', () => {
    event('r1', { type: 'TOOL_LIVE' });

    expect(find('.tool-live-stop').map((hint) => hint.hidden)).toEqual([false]);
    expect(press()).toBe(false);
    expect(stopped.mock.calls).toEqual([['r1']]);
  });

  it('does not guess between two live runs, and offers Esc on neither', () => {
    event('r1', { type: 'TOOL_LIVE' });
    event('r2', { type: 'TOOL_LIVE' });

    expect(find('.tool-live-stop').map((hint) => hint.hidden)).toEqual([true, true]);
    expect(press()).toBe(true);
    expect(stopped).not.toHaveBeenCalled();
  });

  it('counts a live run that has no line yet, but not one of another conversation', () => {
    const queue = (...ids: string[]) => {
      post({
        type: 'state',
        state: { generationQueue: { active: ids.map((id) => ({ id, kind: 'agent' })) } },
      });
    };
    event('r1', { type: 'TOOL_LIVE' });
    queue('r1', 'r2');
    press();
    expect(stopped).not.toHaveBeenCalled();

    queue('r1', 'elsewhere');
    press();
    expect(stopped.mock.calls).toEqual([['r1']]);
    queue();
  });

  it('does not stop a run whose card has left the screen', () => {
    event('r1', { type: 'TOOL_LIVE' });
    find('[data-request-id="r1"]')[0]?.remove();

    press();

    expect(stopped).not.toHaveBeenCalled();
  });

  it.each([
    '<input type="text">',
    '<input type="search">',
    '<input>',
    '<textarea></textarea>',
    '<div contenteditable="true" tabindex="0"><b tabindex="0">x</b></div>',
  ])('leaves the key while focus is in %s', (field) => {
    event('r1', { type: 'TOOL_LIVE' });
    document.body.insertAdjacentHTML('beforeend', `<section id="field">${field}</section>`);
    const target = document.querySelector<HTMLElement>('#field b, #field > *:not(div)');
    target?.focus();

    press(target ?? document.body);
    press(document.body);

    expect(stopped).not.toHaveBeenCalled();
  });

  it('does nothing when no run is working', () => {
    expect(press()).toBe(true);
    expect(stopped).not.toHaveBeenCalled();
  });

  it.each([
    '<div id="pickerPanel"></div>',
    '<div id="mentionPanel"></div>',
    '<div id="chatNavBookmarkList"></div>',
    '<div id="chatNavFindBar"></div>',
    '<div id="approvalPanel"></div>',
    '<div id="questionPanel"></div>',
    '<div id="connectionSettingsPanel"></div>',
    '<div id="workspaceMenu" data-open="true"></div>',
    '<details id="moreSettings" open></details>',
  ])('leaves the key to %s', (surface) => {
    event('r1', { type: 'TOOL_LIVE' });
    document.body.insertAdjacentHTML('beforeend', surface);

    press();

    expect(stopped).not.toHaveBeenCalled();
  });

  it('leaves a key somebody else took, a held key, a modifier and a select', () => {
    event('r1', { type: 'TOOL_LIVE' });
    const field = document.body.appendChild(document.createElement('textarea'));
    field.addEventListener('keydown', (key) => {
      key.preventDefault();
    });
    const select = document.body.appendChild(document.createElement('select'));

    press(field);
    press(select);
    press(document.body, { repeat: true });
    press(document.body, { shiftKey: true });

    expect(stopped).not.toHaveBeenCalled();
  });
});

describe('row links', () => {
  const output = (count: number): string =>
    Array.from({ length: count }, (_, index) => `line ${String(index)}`).join('\n');

  it('opens a long output on its last lines and shows all on request', () => {
    event('r1', { type: 'TOOL_DETAIL', callId: 'c', output: output(62) });

    const text = find('.tool-detail-text')[0];
    expect(text?.textContent.split('\n')).toHaveLength(12);
    const all = find('.tool-detail-link')[0];
    expect(all?.textContent).toBe('Show all 62 lines');
    all?.click();
    expect(text?.textContent).toBe(output(62));
    expect(find('.tool-detail-link')).toHaveLength(0);
  });

  it('offers nothing more for a short output', () => {
    event('r1', { type: 'TOOL_DETAIL', callId: 'c', output: output(3) });

    expect(find('.tool-detail-link')).toHaveLength(0);
  });

  it('names the edit to the host, and only the newest run keeps the links', () => {
    const diff = { type: 'TOOL_DETAIL', callId: 'c', lines: [{ sign: '+', text: 'x' }] };
    event('r1', { ...diff, change: 'tx-1' });
    find('.tool-detail-link').forEach((link) => {
      link.click();
    });
    expect(posted.mock.calls).toEqual([
      ['tool-detail', { action: 'diff', change: 'tx-1' }],
      ['tool-detail', { action: 'revert', change: 'tx-1' }],
    ]);

    event('r2', { ...diff, change: 'tx-2' });

    expect(find('[data-request-id="r1"] .tool-detail-actions')).toHaveLength(0);
    expect(find('[data-request-id="r2"] .tool-detail-actions')).toHaveLength(1);
  });
});
