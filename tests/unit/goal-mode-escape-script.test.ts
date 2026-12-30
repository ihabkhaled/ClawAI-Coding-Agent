// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInThisContext } from 'node:vm';

import { describe, expect, it, vi } from 'vitest';

import { renderGoalModeMarkup } from '../../src/webview/goal-mode-markup';

describe('the goal mode form', () => {
  it('closes on Escape', () => {
    document.body.innerHTML = renderGoalModeMarkup((message) => message);
    Object.assign(window, { clawExtras: { post: vi.fn(), on: vi.fn(), threadId: () => null } });
    const script = readFileSync(resolve(process.cwd(), 'media/extras/goal-mode.js'), 'utf8');
    const run = runInThisContext(`(function (window, document) {${script}\n})`) as (
      ...globals: unknown[]
    ) => void;
    run(window, document);
    const form = document.querySelector<HTMLFormElement>('#goalForm');
    document.querySelector<HTMLButtonElement>('[aria-controls="goalForm"]')?.click();
    expect(form?.hidden).toBe(false);

    form?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    expect(form?.hidden).toBe(true);
  });
});

describe('a refused attachment', () => {
  it('is named in the message', () => {
    const script = readFileSync(resolve(process.cwd(), 'media/chat.js'), 'utf8');

    expect(script).toContain('return `${labels.attachmentTypeUnsupported} (${unsupported.name})`;');
  });
});
