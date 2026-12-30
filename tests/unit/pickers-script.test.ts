import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';

import { describe, expect, it, vi } from 'vitest';

import { pickersExtra } from '../../src/webview/extras/pickers-extra';

const SCRIPT = readFileSync(join(__dirname, '..', '..', 'media', 'extras', 'pickers.js'), 'utf8');

interface FakeEvent {
  type?: string;
  key?: string;
  button?: number;
  target?: unknown;
  data?: unknown;
  preventDefault?: () => void;
  stopPropagation?: () => void;
}

type Listener = (event: FakeEvent) => void;

/** The few DOM behaviours the script uses; not a browser. */
class FakeElement {
  id = '';
  className = '';
  textContent = '';
  title = '';
  label = '';
  value = '';
  tagName: string;
  disabled = false;
  tabIndex = 0;
  dir = '';
  type = '';
  children: FakeElement[] = [];
  parent: FakeElement | undefined;
  readonly dataset: Record<string, string> = {};
  readonly style: Record<string, string> = {};
  readonly attributes: Record<string, string> = {};
  readonly listeners: Record<string, Listener> = {};
  readonly changes: string[] = [];
  readonly classList = {
    add: (name: string): void => {
      this.className = `${this.className} ${name}`.trim();
    },
    contains: (name: string): boolean => this.className.split(' ').includes(name),
  };

  constructor(tag = 'div') {
    this.tagName = tag.toUpperCase();
  }
  get options(): FakeElement[] {
    return this.all().filter((node) => node.tagName === 'OPTION');
  }
  all(): FakeElement[] {
    return this.children.flatMap((child) => [child, ...child.all()]);
  }
  append(...nodes: FakeElement[]): void {
    for (const node of nodes) {
      node.parent = this;
      this.children.push(node);
    }
  }
  remove(): void {
    if (this.parent) this.parent.children = this.parent.children.filter((node) => node !== this);
  }
  contains(node: unknown): boolean {
    return this.all().includes(node as FakeElement);
  }
  querySelectorAll(selector: string): FakeElement[] {
    if (selector === 'optgroup') return this.all().filter((node) => node.tagName === 'OPTGROUP');
    if (selector === 'option') return this.options;
    return this.all().filter((node) => node.classList.contains('picker-row') && !node.disabled);
  }
  setAttribute(name: string, value: string): void {
    this.attributes[name] = value;
  }
  getAttribute(name: string): string | undefined {
    return this.attributes[name];
  }
  addEventListener(name: string, listener: Listener): void {
    this.listeners[name] = listener;
  }
  dispatchEvent(event: FakeEvent): void {
    if (event.type === 'change') this.changes.push(this.value);
  }
  closest(): null {
    return null;
  }
  getBoundingClientRect(): { top: number; bottom: number } {
    return { top: 500, bottom: 520 };
  }
  focus(): void {
    // Focus is not modelled.
  }
}

function option(value: string, text: string): FakeElement {
  const node = new FakeElement('option');
  node.value = value;
  node.textContent = text;
  return node;
}

function panel() {
  const labels = new FakeElement();
  Object.assign(labels.dataset, { history: 'History', model: 'Model', pinned: 'Pinned' });
  const history = new FakeElement('select');
  history.append(
    option('', 'Recent conversations'),
    option('old', 'Split payments'),
    option('new', 'Fix health check'),
  );
  const model = new FakeElement('select');
  const routing = new FakeElement('optgroup');
  routing.append(option('AUTO', 'Automatic routing'));
  const provider = new FakeElement('optgroup');
  provider.label = 'OLLAMA';
  provider.append(option('OLLAMA:kimi', 'Kimi · $$'));
  model.append(routing, provider);
  model.value = 'AUTO';
  const judge = new FakeElement('select');
  const judges = new FakeElement('optgroup');
  judges.label = 'OLLAMA';
  judges.append(option('OLLAMA:kimi', 'Kimi'));
  judge.append(option('', 'First selected model'), judges);
  const byId: Record<string, FakeElement> = {
    '#judgeModel': judge,
    '#pickersLabels': labels,
    '#historySelect': history,
    '#modelSelect': model,
  };
  const body = new FakeElement('body');
  const windowListeners: Record<string, Listener> = {};
  const documentListeners: Record<string, Listener> = {};
  runInNewContext(SCRIPT, {
    Date,
    Intl,
    Event: class {
      constructor(readonly type: string) {}
    },
    document: {
      body,
      documentElement: { lang: 'en' },
      querySelector: (selector: string) => byId[selector] ?? null,
      createElement: (tag: string) => new FakeElement(tag),
      addEventListener: (name: string, listener: Listener) => {
        documentListeners[name] = listener;
      },
    },
    window: {
      innerHeight: 800,
      addEventListener: (name: string, listener: Listener) => {
        windowListeners[name] = listener;
      },
    },
  });
  const message = (data: unknown): void => windowListeners.message?.({ data });
  const press = (select: FakeElement): void =>
    select.listeners.mousedown?.({ button: 0, preventDefault: vi.fn() });
  const texts = (className: string): string[] =>
    body
      .all()
      .filter((node) => node.classList.contains(className))
      .map((node) => node.textContent);
  const rows = (): FakeElement[] =>
    body.all().filter((node) => node.classList.contains('picker-row'));
  return { body, documentListeners, history, judge, message, model, press, rows, texts };
}

const ago = (milliseconds: number): string => new Date(Date.now() - milliseconds).toISOString();

describe('the history and model lists', () => {
  it('names its labels for the script', () => {
    const markup = pickersExtra.markup?.((text) => `[${text}]`) ?? '';
    expect(markup).toContain('data-model="[Model]"');
    expect(markup).toContain('data-pinned="[Pinned]"');
  });

  it('groups history by day, newest first, with a short age', () => {
    const view = panel();
    view.message({
      type: 'state',
      state: {
        history: [
          { id: 'old', updatedAt: ago(3 * 86_400_000) },
          { id: 'new', updatedAt: ago(0) },
        ],
      },
    });
    view.press(view.history);

    expect(view.texts('picker-name')).toEqual(['Fix health check', 'Split payments']);
    expect(view.texts('picker-heading')[0]).toBe('Today');
    expect(view.texts('picker-mark')).toEqual(['now', '3d']);
    view.rows()[0]?.listeners.click?.({});
    expect(view.history.changes).toEqual(['new']);
    expect(view.rows()).toHaveLength(0);
  });

  it('does not reload the conversation that is already open', () => {
    const view = panel();
    view.history.value = 'new';
    view.press(view.history);
    view
      .rows()
      .find((row) => row.attributes['aria-selected'] === 'true')
      ?.listeners.click?.({});

    expect(view.history.changes).toEqual([]);
    expect(view.rows()).toHaveLength(0);
  });

  it('lists the models with their cost mark and fires change only on a new pick', () => {
    const view = panel();
    view.message({
      type: 'state',
      state: { models: [{ key: 'OLLAMA:kimi', displayName: 'Kimi', costClass: 'STANDARD' }] },
    });
    view.press(view.model);

    expect(view.texts('picker-name')).toEqual(['Automatic routing', 'Kimi']);
    expect(view.texts('picker-mark')).toEqual(['', '$$']);
    expect(view.rows()[0]?.attributes['aria-selected']).toBe('true');
    view.rows()[0]?.listeners.click?.({});
    expect(view.model.changes).toEqual([]);
    view.press(view.model);
    view.rows()[1]?.listeners.click?.({});
    expect(view.model.changes).toEqual(['OLLAMA:kimi']);
  });

  it('gives the model list a search box that narrows the rows and keeps the history plain', () => {
    const view = panel();
    view.press(view.model);
    const find = (className: string): FakeElement | undefined =>
      view.body.all().find((node) => node.classList.contains(className));
    const search = find('picker-search');
    expect(search).toBeDefined();
    Object.assign(search as object, { value: 'kim' });
    search?.listeners.input?.({});
    const hidden = view.rows().map((row) => (row as FakeElement & { hidden?: boolean }).hidden);
    expect(hidden).toEqual([true, false]);

    view.press(view.history);
    expect(find('picker-search')).toBeUndefined();
  });

  it('closes on Escape without choosing, and on an account reset', () => {
    const view = panel();
    view.press(view.model);
    const stopPropagation = vi.fn();
    view.documentListeners.keydown?.({
      key: 'Escape',
      target: view.rows()[0],
      preventDefault: vi.fn(),
      stopPropagation,
    });
    expect(stopPropagation).toHaveBeenCalled();
    expect(view.rows()).toHaveLength(0);

    view.press(view.history);
    view.message({ type: 'accountReset' });
    expect(view.rows()).toHaveLength(0);
    expect(view.model.changes).toEqual([]);
  });

  it('gives the judge the same searchable list, with the first selected model leading', () => {
    const view = panel();
    view.press(view.judge);

    expect(view.texts('picker-name')).toEqual(['First selected model', 'Kimi']);
    expect(view.body.all().some((node) => node.classList.contains('picker-search'))).toBe(true);
    expect(view.body.all().some((node) => node.classList.contains('picker-link'))).toBe(false);
    view.rows()[1]?.listeners.click?.({});
    expect(view.judge.changes).toEqual(['OLLAMA:kimi']);
  });

  it('opens nothing when there is nothing to list', () => {
    const view = panel();
    view.history.children = [option('', 'Recent conversations')];
    view.press(view.history);
    expect(view.body.children).toHaveLength(0);
  });
});
