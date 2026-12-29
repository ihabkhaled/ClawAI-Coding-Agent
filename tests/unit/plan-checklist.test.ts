// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInThisContext } from 'node:vm';

import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { planChecklistExtra } from '../../src/webview/extras/plan-checklist-extra';

import type { ExtensionSnapshot } from '../../src/core/extension-state';

let receive: (payload: unknown) => void = () => undefined;

const run = (...ids: string[]): void => {
  window.dispatchEvent(
    new MessageEvent('message', {
      data: {
        type: 'state',
        state: { generationQueue: { active: ids.map((id) => ({ id, kind: 'agent' })) } },
      },
    }),
  );
};

const card = (id: string): string =>
  `<article class="message-assistant" data-request-id="${id}"><div class="message-card"><ol class="request-activity"></ol><div class="message-body"></div></div></article>`;

const tasks = (...rows: [string, string][]) => tasksOf('r1', ...rows);

const tasksOf = (requestId: string | undefined, ...rows: [string, string][]) => ({
  requestId,
  tasks: rows.map(([title, status]) => ({ title, status })),
});

const texts = (selector: string): (string | null)[] =>
  [...document.querySelectorAll(selector)].map((node) => node.textContent);

beforeAll(() => {
  Object.assign(globalThis, { CSS: { escape: (text: string): string => text } });
  Object.assign(window, {
    clawExtras: {
      on: (_id: string, listener: (payload: unknown) => void) => {
        receive = listener;
      },
    },
  });
  document.body.innerHTML =
    '<div id="planChecklistLabels" data-title="Plan · {0} of {1}" data-done="Done" data-in-progress="In progress" data-pending="Pending" data-blocked="Blocked"></div>';
  const source = readFileSync(resolve(process.cwd(), 'media/extras/plan-checklist.js'), 'utf8');
  const load = runInThisContext(`(function (window, document, CSS) {${source}\n})`) as (
    ...globals: unknown[]
  ) => void;
  load(window, document, (globalThis as unknown as { CSS: unknown }).CSS);
});

beforeEach(() => {
  document.body.innerHTML = card('r1') + card('r2');
});

describe('plan checklist', () => {
  it('draws done, current, pending and blocked as text above the activity rows', () => {
    run('r1');
    receive(
      tasks(
        ['<b>Read</b>', 'done'],
        ['Write', 'in-progress'],
        ['Docs', 'pending'],
        ['X', 'blocked'],
      ),
    );

    expect(texts('.plan-heading')).toEqual(['Plan · 1 of 4']);
    expect(texts('.plan-title')).toEqual(['<b>Read</b>', 'Write', 'Docs', 'X']);
    expect(texts('.plan-item .sr-only')).toEqual(['Done', 'In progress', 'Pending', 'Blocked']);
    expect(document.querySelector('b')).toBeNull();
    expect(document.querySelector('.plan-checklist')?.nextElementSibling?.className).toBe(
      'request-activity',
    );
  });

  it('updates in place, and removes the list when it is emptied', () => {
    run('r1');
    receive(tasks(['A', 'in-progress']));
    receive(tasks(['A', 'done']));
    expect(texts('.plan-heading')).toEqual(['Plan · 1 of 1']);

    receive(tasks());
    expect(texts('.plan-heading')).toEqual([]);
  });

  it('draws only into the run that set the list, whatever else is running', () => {
    run('r2');
    receive(tasks(['A', 'done']));
    run('r1', 'r2');
    receive(tasks(['A', 'done'], ['B', 'pending']));

    expect(texts('[data-request-id="r2"] .plan-heading')).toEqual([]);
    expect(texts('[data-request-id="r1"] .plan-heading')).toEqual(['Plan · 1 of 2']);
  });

  it("leaves one run's drawing alone when another run sets its list", () => {
    receive(tasks(['A', 'done']));
    receive(tasksOf('r2', ['B', 'pending']));
    receive(tasksOf('r2'));

    expect(texts('.plan-title')).toEqual(['A']);
  });

  it('draws nothing without an owner on screen, or from a bad payload', () => {
    run('r1');
    receive(tasksOf('elsewhere', ['A', 'pending']));
    receive(tasksOf(undefined, ['B', 'pending']));
    receive({ requestId: 'r1', tasks: 'no' });

    expect(texts('.plan-heading')).toEqual([]);
  });
});

describe('plan checklist payload', () => {
  it('redacts titles and leaves notes in the host', () => {
    const snapshot = {
      tasksRequestId: 'r1',
      tasks: [{ id: '1', title: 'use password=hunter2abc', status: 'pending', note: 'private' }],
    } as unknown as ExtensionSnapshot;

    const sent = JSON.stringify(planChecklistExtra.payload?.(snapshot));

    expect(sent).not.toContain('hunter2abc');
    expect(sent).not.toContain('private');
    expect(sent).toContain('"requestId":"r1"');
  });
});
