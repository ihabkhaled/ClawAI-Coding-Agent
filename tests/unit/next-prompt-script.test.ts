import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';

import { describe, expect, it, vi } from 'vitest';

import { nextPromptExtra } from '../../src/webview/extras/next-prompt-extra';

const SCRIPT = readFileSync(
  join(__dirname, '..', '..', 'media', 'extras', 'next-prompt.js'),
  'utf8',
);
const markup = nextPromptExtra.markup?.((message) => `[${message}]`) ?? '';

interface FakeEvent {
  key?: string;
  type?: string;
  shiftKey?: boolean;
  isComposing?: boolean;
  defaultPrevented?: boolean;
  preventDefault?: () => void;
}

/** The few DOM behaviours the script uses; not a browser. */
class FakeElement {
  textContent = '';
  hidden = false;
  value = '';
  focused = 0;
  readonly listeners: Record<string, (event: FakeEvent) => void> = {};

  addEventListener(name: string, listener: (event: FakeEvent) => void): void {
    this.listeners[name] = listener;
  }
  dispatchEvent(event: FakeEvent): void {
    this.listeners[event.type ?? '']?.(event);
  }
  setSelectionRange(): void {
    // The caret is not modelled.
  }
  focus(): void {
    this.focused += 1;
  }
}

function panel() {
  const elements = new Map(
    ['nextPrompt', 'nextPromptText', 'nextPromptUse', 'nextPromptDismiss', 'prompt'].map((id) => [
      id,
      new FakeElement(),
    ]),
  );
  const get = (id: string): FakeElement => {
    const element = elements.get(id);
    if (element === undefined) throw new Error(`no element ${id}`);
    return element;
  };
  get('nextPrompt').hidden = true;
  const post = vi.fn();
  let thread: string | undefined = 't-1';
  let listener: (payload: unknown) => void = () => undefined;
  let tick: (() => void) | undefined;
  const document = {
    querySelector: (selector: string) => elements.get(selector.slice(1)) ?? null,
    visibilityState: 'visible',
  };
  const window = {
    Event: class {
      constructor(readonly type: string) {}
    },
    setInterval: (run: () => void) => {
      tick = run;
      return 1;
    },
    clearInterval: () => {
      tick = undefined;
    },
    clawExtras: {
      post,
      on: (_id: string, handler: (payload: unknown) => void) => {
        listener = handler;
      },
      threadId: () => thread,
    },
  };
  runInNewContext(SCRIPT, { window, document });
  const press = (key: string, extra: FakeEvent = {}): boolean => {
    const preventDefault = vi.fn();
    get('prompt').listeners.keydown?.({ key, preventDefault, ...extra });
    return preventDefault.mock.calls.length > 0;
  };
  const type = (text: string): void => {
    get('prompt').value = text;
    get('prompt').dispatchEvent({ type: 'input' });
  };
  const receive = (payload: unknown): void => {
    listener(payload);
  };
  return {
    document,
    get,
    post,
    press,
    receive,
    type,
    offer: (text = 'Run the tests'): void => {
      receive({ type: 'finished' });
      receive({ type: 'suggestion', threadId: 't-1', text });
    },
    openThread: (id: string | undefined): void => {
      thread = id;
    },
    tick: (): void => {
      tick?.();
    },
  };
}

describe('next-prompt.js', () => {
  it('asks only for an empty message box in a visible conversation', () => {
    const view = panel();
    view.get('prompt').value = 'typing';
    view.receive({ type: 'finished' });
    view.get('prompt').value = '';
    view.openThread(undefined);
    view.receive({ type: 'finished' });
    view.openThread('t-1');
    view.document.visibilityState = 'hidden';
    view.receive({ type: 'finished' });
    expect(view.post).not.toHaveBeenCalled();

    view.document.visibilityState = 'visible';
    view.receive({ type: 'finished' });
    expect(view.post.mock.calls).toEqual([['next-prompt', { type: 'want', threadId: 't-1' }]]);
  });

  it('puts the suggestion in the message box on Tab and never sends it', () => {
    const view = panel();
    view.offer();
    expect(view.get('nextPrompt').hidden).toBe(false);
    expect(view.get('nextPromptText').textContent).toBe('Run the tests');

    expect(view.press('Tab')).toBe(true);
    expect(view.get('prompt').value).toBe('Run the tests');
    expect(view.get('nextPrompt').hidden).toBe(true);
    expect(view.post).toHaveBeenCalledTimes(1);
  });

  it('leaves Tab alone when nothing is shown, and Shift+Tab always', () => {
    const view = panel();
    expect(view.press('Tab')).toBe(false);
    view.offer();
    expect(view.press('Tab', { shiftKey: true })).toBe(false);
    expect(view.press('Tab', { isComposing: true })).toBe(false);
    expect(view.get('prompt').value).toBe('');
  });

  it('goes away on typing, Escape and the dismiss button', () => {
    const view = panel();
    view.offer();
    view.type('a');
    expect(view.get('nextPrompt').hidden).toBe(true);
    view.get('prompt').value = '';

    view.offer();
    expect(view.press('Escape')).toBe(true);
    expect(view.get('nextPrompt').hidden).toBe(true);

    view.offer();
    view.get('nextPromptDismiss').listeners.click?.({});
    expect(view.get('nextPrompt').hidden).toBe(true);
    expect(view.get('prompt').focused).toBe(1);
  });

  it('tells the host to stop when the user types before the answer', () => {
    const view = panel();
    view.receive({ type: 'finished' });
    view.type('a');
    expect(view.post).toHaveBeenLastCalledWith('next-prompt', { type: 'drop', threadId: 't-1' });
    view.get('prompt').value = '';
    view.receive({ type: 'suggestion', threadId: 't-1', text: 'late' });
    expect(view.get('nextPrompt').hidden).toBe(true);
  });

  it('drops a late suggestion after a chat switch, and hides a shown one', () => {
    const view = panel();
    view.receive({ type: 'finished' });
    view.openThread('t-2');
    view.receive({ type: 'suggestion', threadId: 't-1', text: 'late' });
    expect(view.get('nextPrompt').hidden).toBe(true);

    view.openThread('t-1');
    view.offer();
    view.openThread('t-2');
    expect(view.press('Tab')).toBe(false);
    expect(view.get('prompt').value).toBe('');

    view.openThread('t-1');
    view.offer();
    view.openThread('t-2');
    view.tick();
    expect(view.get('nextPrompt').hidden).toBe(true);
  });

  it('ignores a suggestion it did not ask for and hides when work starts', () => {
    const view = panel();
    view.receive({ type: 'suggestion', threadId: 't-1', text: 'unasked' });
    expect(view.get('nextPrompt').hidden).toBe(true);
    view.offer();
    view.receive({ type: 'clear' });
    expect(view.get('nextPrompt').hidden).toBe(true);
  });
});

describe('nextPromptExtra', () => {
  it('starts hidden and draws every element its script needs', () => {
    expect(markup).toMatch(/<section id="nextPrompt"[^>]*\shidden/u);
    for (const id of ['nextPromptText', 'nextPromptUse', 'nextPromptDismiss']) {
      expect(markup).toContain(`id="${id}"`);
    }
  });

  it('never turns model text into markup', () => {
    expect(SCRIPT).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(/u);
  });
});
