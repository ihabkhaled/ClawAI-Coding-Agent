import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';

import { describe, expect, it, vi } from 'vitest';

import { promptImproverExtra } from '../../src/webview/extras/prompt-improver-extra';

const SCRIPT = readFileSync(
  join(__dirname, '..', '..', 'media', 'extras', 'prompt-improver.js'),
  'utf8',
);
const MARKUP = promptImproverExtra.markup?.((message) => `[${message}]`) ?? '';

/** The few DOM behaviours the script uses; not a browser. */
class FakeElement {
  textContent = '';
  value = '';
  maxLength = 20_000;
  hidden = false;
  disabled = false;
  children: FakeElement[] = [];
  next: FakeElement | undefined;
  readonly dataset: Record<string, string> = {};
  readonly attributes: Record<string, string> = {};
  readonly listeners: Record<string, (() => void)[]> = {};

  constructor(private readonly page: { activeElement: FakeElement | null }) {}

  addEventListener(name: string, listener: () => void): void {
    (this.listeners[name] ??= []).push(listener);
  }
  dispatchEvent(event: { type: string }): void {
    for (const listener of this.listeners[event.type] ?? []) listener();
  }
  click(): void {
    this.dispatchEvent({ type: 'click' });
  }
  focus(): void {
    this.page.activeElement = this;
  }
  contains(element: FakeElement | null): boolean {
    return element !== null && this.children.includes(element);
  }
  getAttribute(name: string): string | null {
    return this.attributes[name] ?? null;
  }
  setSelectionRange(): void {
    // The caret is not modelled.
  }
  after(element: FakeElement): void {
    this.next = element;
  }
}

const IDS = {
  bar: 'promptImprover',
  start: 'promptImproverStart',
  status: 'promptImproverStatus',
  cancel: 'promptImproverCancel',
  swap: 'promptImproverSwap',
  prompt: 'prompt',
  send: 'sendButton',
  voice: 'voiceButton',
};

function panel(draft = 'fix login') {
  const page: { activeElement: FakeElement | null } = { activeElement: null };
  const make = (): FakeElement => new FakeElement(page);
  const view = {
    bar: make(),
    start: make(),
    status: make(),
    cancel: make(),
    swap: make(),
    prompt: make(),
    send: make(),
    voice: make(),
  };
  view.bar.hidden = true;
  view.bar.children = [view.status, view.cancel, view.swap];
  Object.assign(view.bar.dataset, {
    working: 'working',
    done: 'done',
    restored: 'restored',
    edited: 'edited',
    stopped: 'stopped',
    tooLong: 'too long',
    undo: 'undo',
    use: 'use',
  });
  view.prompt.value = draft;
  view.send.disabled = draft === '';
  const byId = new Map<string, FakeElement>(
    Object.entries(IDS).map(([name, id]) => [`#${id}`, view[name as keyof typeof view]]),
  );
  const post = vi.fn();
  let observed: () => void = () => undefined;
  let listener: (payload: unknown) => void = () => undefined;
  let onMessage: () => void = () => undefined;
  let count = 0;
  const window = {
    crypto: { randomUUID: () => `id-${String((count += 1))}` },
    Event: class {
      constructor(readonly type: string) {}
    },
    MutationObserver: class {
      constructor(callback: () => void) {
        observed = callback;
      }
      observe(): void {
        // The test calls the callback itself.
      }
    },
    addEventListener: (_name: string, handler: () => void) => {
      onMessage = handler;
    },
    clawExtras: {
      post,
      on: (_id: string, handler: (payload: unknown) => void) => {
        listener = handler;
      },
    },
  };
  const document = Object.assign(page, {
    querySelector: (selector: string) => byId.get(selector) ?? null,
  });
  runInNewContext(SCRIPT, { window, document });
  return {
    ...view,
    page,
    post,
    type: (text: string) => {
      view.prompt.value = text;
      view.prompt.dispatchEvent({ type: 'input' });
    },
    /** chat.js empties the box without an input event and disables Send. */
    sent: () => {
      view.prompt.value = '';
      view.send.disabled = true;
      observed();
    },
    hostMessage: () => {
      onMessage();
    },
    receive: (payload: unknown) => {
      listener(payload);
    },
  };
}

function improved(draft = 'fix login') {
  const view = panel(draft);
  view.start.click();
  view.receive({ type: 'improved', requestId: 'id-1', text: 'Fix the login.' });
  return view;
}

describe('prompt-improver.js', () => {
  it('sits in the message box row and is off for an empty box', () => {
    const view = panel('');
    expect(view.voice.next).toBe(view.start);
    expect(view.start.disabled).toBe(true);
    expect(panel().start.disabled).toBe(false);
  });

  it('asks once, shows that it works, and offers Cancel', () => {
    const view = panel();
    view.start.click();
    view.start.click();
    expect(view.post.mock.calls).toEqual([
      ['prompt-improver', { type: 'improve', requestId: 'id-1', draft: 'fix login' }],
    ]);
    expect(view.status.textContent).toBe('working');
    expect(view.start.disabled).toBe(true);
    expect(view.cancel.hidden).toBe(false);
    expect(view.page.activeElement).toBe(view.cancel);
  });

  it('shows the rewrite in the box and never sends it', () => {
    const view = improved();
    expect(view.prompt.value).toBe('Fix the login.');
    expect(view.status.textContent).toBe('done');
    expect(view.page.activeElement).toBe(view.prompt);
    expect(view.post).toHaveBeenCalledTimes(1);
    expect(SCRIPT).not.toMatch(/requestSubmit|\.submit\(|send\.click/u);
  });

  it('undoes to the exact original and back, keeping later edits', () => {
    const view = improved('  fix\n login ');
    view.type('Fix the login today.');
    expect(view.swap.textContent).toBe('undo');
    view.swap.click();
    expect(view.prompt.value).toBe('  fix\n login ');
    expect(view.swap.textContent).toBe('use');
    view.swap.click();
    expect(view.prompt.value).toBe('Fix the login today.');
  });

  it('never overwrites a draft edited meanwhile, and offers the rewrite instead', () => {
    const view = panel();
    view.start.click();
    view.type('fix login now');
    view.receive({ type: 'improved', requestId: 'id-1', text: 'Fix the login.' });
    expect(view.prompt.value).toBe('fix login now');
    expect(view.status.textContent).toBe('edited');
    view.swap.click();
    expect(view.prompt.value).toBe('Fix the login.');
    view.swap.click();
    expect(view.prompt.value).toBe('fix login now');
  });

  it('cancels, and ignores an answer that comes too late', () => {
    const view = panel();
    view.start.click();
    view.cancel.click();
    expect(view.post).toHaveBeenLastCalledWith('prompt-improver', {
      type: 'cancel',
      requestId: 'id-1',
    });
    view.receive({ type: 'improved', requestId: 'id-1', text: 'Fix the login.' });
    expect(view.prompt.value).toBe('fix login');
    expect(view.status.textContent).toBe('stopped');
    expect(view.start.disabled).toBe(false);
  });

  it('shows why the message was kept until the next keystroke', () => {
    const view = panel();
    view.start.click();
    view.receive({ type: 'kept', requestId: 'id-1', message: 'already clear' });
    expect(view.status.textContent).toBe('already clear');
    expect(view.prompt.value).toBe('fix login');
    view.type('fix logins');
    expect(view.bar.hidden).toBe(true);
  });

  it('stops the question when the message is sent meanwhile', () => {
    const view = panel();
    view.start.click();
    view.sent();
    expect(view.post).toHaveBeenLastCalledWith('prompt-improver', {
      type: 'cancel',
      requestId: 'id-1',
    });
    expect(view.bar.hidden).toBe(true);
  });

  it('cannot bring old text back after a send or an account change', () => {
    const sent = improved();
    sent.sent();
    sent.swap.click();
    expect(sent.prompt.value).toBe('');

    const switched = improved();
    switched.prompt.value = '';
    switched.hostMessage();
    switched.type('new text');
    switched.swap.click();
    expect(switched.prompt.value).toBe('new text');
  });

  it('stops dictation first and refuses a text over the limit', () => {
    const view = panel('a'.repeat(20_001));
    const stopped = vi.fn();
    view.voice.attributes['aria-pressed'] = 'true';
    view.voice.addEventListener('click', stopped);
    view.start.click();
    expect(stopped).toHaveBeenCalledTimes(1);
    expect(view.status.textContent).toBe('too long');
    expect(view.post).not.toHaveBeenCalled();
  });
});

describe('promptImproverExtra', () => {
  it('draws every element and label its script uses', () => {
    for (const [, id] of SCRIPT.matchAll(/byId\('(promptImprover\w*)'\)/gu)) {
      expect(MARKUP).toContain(`id="${id ?? ''}"`);
    }
    for (const [, name] of SCRIPT.matchAll(/labels\.(\w+)/gu)) {
      const attribute = (name ?? '').replaceAll(/[A-Z]/gu, (letter) => `-${letter.toLowerCase()}`);
      expect(MARKUP).toContain(`data-${attribute}="[`);
    }
  });

  it('says that it uses the allowance, is announced, and writes no markup', () => {
    expect(MARKUP).toMatch(/title="\[[^"]*allowance[^"]*\]"/u);
    expect(MARKUP).toContain('role="status"');
    expect(SCRIPT).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|eval\(/u);
  });
});
