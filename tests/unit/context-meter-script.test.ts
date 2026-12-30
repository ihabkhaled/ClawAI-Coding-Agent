import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';

import { describe, expect, it, vi } from 'vitest';

const SCRIPT = readFileSync(
  join(__dirname, '..', '..', 'media', 'extras', 'context-meter.js'),
  'utf8',
);

/** The few DOM behaviours the script uses; not a browser. */
class FakeElement {
  textContent = '';
  className = '';
  hidden = false;
  disabled = false;
  children: FakeElement[] = [];
  readonly dataset: Record<string, string> = {};
  readonly style: Record<string, string> = {};
  readonly attributes: Record<string, string> = {};
  readonly listeners: Record<string, () => void> = {};
  bodies: Record<string, FakeElement[]> = {};

  setAttribute(name: string, value: string): void {
    this.attributes[name] = value;
  }
  addEventListener(name: string, listener: () => void): void {
    this.listeners[name] = listener;
  }
  append(...items: FakeElement[]): void {
    this.children.push(...items);
  }
  replaceChildren(...items: FakeElement[]): void {
    this.children = items;
  }
  querySelectorAll(selector: string): FakeElement[] {
    return this.bodies[selector] ?? [];
  }
}

const IDS = [
  'contextMeter',
  'contextMeterBar',
  'contextMeterFill',
  'contextMeterValue',
  'contextMeterState',
  'contextMeterDetails',
  'contextMeterBreakdown',
  'contextMeterHint',
  'contextMeterCompact',
  'tokenCount',
  'conversation',
];

function body(text: string): FakeElement {
  const element = new FakeElement();
  element.textContent = text;
  return element;
}

function panel() {
  const elements = new Map(IDS.map((id) => [id, new FakeElement()]));
  const get = (id: string): FakeElement => {
    const element = elements.get(id);
    if (element === undefined) throw new Error(`no element ${id}`);
    return element;
  };
  get('contextMeter').hidden = true;
  Object.assign(get('contextMeter').dataset, {
    used: '{0} of {1} used',
    gapAutomatic: 'gap automatic',
    gapUnreported: 'gap unreported',
    tight: 'nearly full',
    over: 'full',
    messages: 'messages',
    answers: 'answers',
    rest: 'rest',
    reserved: 'reserved',
    free: 'free',
  });
  get('contextMeterHint').dataset.hint = 'summarize?';
  get('conversation').bodies = {
    '.message-user .message-body': [body('abcd')],
    '.message-assistant .message-body': [body('abcdefgh')],
  };

  const observers = new Map<FakeElement, () => void>();
  const timers: (() => void)[] = [];
  const post = vi.fn();
  let thread: string | undefined = 't-1';
  let listener: (payload: unknown) => void = () => undefined;
  const window = {
    TextEncoder,
    MutationObserver: class {
      constructor(private readonly callback: () => void) {}
      observe(target: FakeElement): void {
        observers.set(target, this.callback);
      }
    },
    setTimeout: (callback: () => void) => timers.push(callback),
    clawExtras: {
      post,
      on: (_id: string, handler: (payload: unknown) => void) => {
        listener = handler;
      },
      threadId: () => thread,
    },
  };
  const document = {
    querySelector: (selector: string) => elements.get(selector.slice(1)) ?? null,
    createElement: () => new FakeElement(),
  };
  runInNewContext(SCRIPT, { window, document });

  const settle = (): void => {
    for (const run of timers.splice(0)) run();
  };
  const chip = (text: string): void => {
    get('tokenCount').textContent = text;
    observers.get(get('tokenCount'))?.();
  };
  return {
    chip,
    elements,
    get,
    post,
    settle,
    conversationChanged: () => {
      observers.get(get('conversation'))?.();
    },
    receive: (payload: unknown) => {
      listener(payload);
    },
    openThread: (id: string | undefined) => {
      thread = id;
    },
  };
}

const known = { type: 'window', totalTokens: 40_000, gap: null };

function reading(overrides: Record<string, unknown> = {}) {
  return {
    type: 'reading',
    threadId: 't-1',
    state: 'ok',
    usedTokens: 1_000,
    totalTokens: 40_000,
    percent: 3,
    offerCompaction: false,
    gap: null,
    reservedTokens: 10_000,
    breakdown: [{ category: 'rest', tokens: 1_000 }],
    ...overrides,
  };
}

function measured(total = '1000 / 40000 tokens') {
  const view = panel();
  view.receive(known);
  view.chip(total);
  view.settle();
  return view;
}

describe('context-meter.js', () => {
  it('sends the number the token chip shows, once per change', () => {
    const view = measured();
    expect(view.post.mock.calls).toEqual([
      [
        'context-meter',
        { type: 'measure', threadId: 't-1', usedTokens: 1_000, messageBytes: 4, answerBytes: 8 },
      ],
    ]);
    view.chip('1000 / 40000 tokens');
    view.settle();
    expect(view.post).toHaveBeenCalledTimes(1);
  });

  it('stays hidden while nothing has used tokens', () => {
    const view = measured('0 / 40000 tokens');
    expect(view.post).not.toHaveBeenCalled();
    expect(view.get('contextMeter').hidden).toBe(true);
  });

  it('shows the level in text and to a screen reader, with the breakdown', () => {
    const view = measured();
    view.receive(reading({ state: 'tight' }));
    const bar = view.get('contextMeterBar');
    expect(view.get('contextMeter').hidden).toBe(false);
    expect(view.get('contextMeterValue').textContent).toBe('1000 of 40000 used');
    expect(bar.attributes['aria-valuetext']).toBe('1000 of 40000 used. nearly full');
    expect(bar.attributes['aria-valuenow']).toBe('1000');
    expect(view.get('contextMeterFill').style.inlineSize).toBe('3%');
    const rows = view.get('contextMeterBreakdown').children;
    expect(rows.map((row) => row.children.map((cell) => cell.textContent))).toEqual([
      ['rest', '1000'],
      ['reserved', '10000'],
      ['free', '29000'],
    ]);
  });

  it('shows no bar and no number for an unknown window', () => {
    const view = measured();
    const unknown = { state: 'unknown', totalTokens: null, percent: null, reservedTokens: null };
    view.receive(reading({ ...unknown, gap: 'automatic' }));
    expect(view.get('contextMeterBar').hidden).toBe(true);
    expect(view.get('contextMeterValue').textContent).toBe('gap automatic');
    view.receive(reading({ ...unknown, gap: 'unreported' }));
    expect(view.get('contextMeterValue').textContent).toBe('gap unreported');
  });

  it('drops a late answer about another conversation or an older total', () => {
    const view = measured();
    view.receive(reading({ threadId: 't-2' }));
    view.receive(reading({ usedTokens: 999 }));
    expect(view.get('contextMeter').hidden).toBe(true);
  });

  it('hides at once when another conversation opens, and measures it', () => {
    const view = measured();
    view.receive(reading());
    view.openThread('t-2');
    view.chip('1000 / 40000 tokens');
    expect(view.get('contextMeter').hidden).toBe(true);
    view.settle();
    expect(view.post).toHaveBeenCalledTimes(2);
  });

  it('offers to summarize, but not while the inline offer already asks', () => {
    const view = measured();
    view.receive(reading({ offerCompaction: true }));
    expect(view.get('contextMeterCompact').hidden).toBe(false);
    expect(view.get('contextMeterHint').textContent).toBe('summarize?');

    view.elements.set('compactionOffer', new FakeElement());
    view.conversationChanged();
    expect(view.get('contextMeterCompact').hidden).toBe(true);
    expect(view.get('contextMeterHint').textContent).toBe('');
  });

  it('asks once for the open conversation and frees the button when the host is done', () => {
    const view = measured();
    view.receive(reading({ offerCompaction: true }));
    const button = view.get('contextMeterCompact');
    button.listeners.click?.();
    expect(view.post).toHaveBeenLastCalledWith('context-meter', {
      type: 'compact',
      threadId: 't-1',
    });
    expect(button.disabled).toBe(true);
    view.receive({ type: 'compactEnded' });
    expect(button.disabled).toBe(false);
  });

  it('does nothing on a click after the conversation changed under the button', () => {
    const view = measured();
    view.receive(reading({ offerCompaction: true }));
    view.openThread('t-2');
    view.get('contextMeterCompact').listeners.click?.();
    expect(view.post).toHaveBeenCalledTimes(1);
  });
});
