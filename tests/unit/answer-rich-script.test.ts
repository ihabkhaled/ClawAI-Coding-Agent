import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';

import { describe, expect, it, vi } from 'vitest';

import { answerDirection } from '../../src/core/answer-direction';
import { answerRichParts } from '../../src/core/answer-rich-view';

const MEDIA = join(__dirname, '..', '..', 'media');
const SCRIPT = readFileSync(join(MEDIA, 'extras', 'answer-rich.js'), 'utf8');

/** The few DOM behaviours the script uses; not a browser. */
class FakeNode {
  className = '';
  tabIndex = -1;
  dir = '';
  open = false;
  isConnected = true;
  children: FakeNode[] = [];
  parent: FakeNode | undefined;
  readonly dataset: Record<string, string> = {};
  readonly attributes: Record<string, string> = {};
  readonly listeners: Record<string, (event?: unknown) => void> = {};
  title = '';

  constructor(
    readonly tag: string,
    public data?: string,
  ) {}

  get firstChild(): FakeNode | undefined {
    return this.children[0];
  }
  get textContent(): string {
    return this.data ?? this.children.map((child) => child.textContent).join('');
  }
  set textContent(text: string) {
    this.children = text === '' ? [] : [new FakeNode('#text', text)];
  }
  setAttribute(name: string, value: string): void {
    this.attributes[name] = value;
  }
  addEventListener(name: string, listener: (event?: unknown) => void): void {
    this.listeners[name] = listener;
  }
  append(...nodes: FakeNode[]): void {
    for (const node of nodes) node.parent = this;
    this.children.push(...nodes);
  }
  replaceWith(...nodes: FakeNode[]): void {
    if (this.parent === undefined) throw new Error('no parent');
    for (const node of nodes) node.parent = this.parent;
    this.parent.children = this.parent.children.flatMap((child) =>
      child === this ? nodes : [child],
    );
  }
  all(): FakeNode[] {
    return this.children.flatMap((child) => [child, ...child.all()]);
  }
}

const options = {
  now: () => 0,
  wording: {
    connection: (from: string, to: string) => `${from} > ${to}`,
    chartName: () => 'a chart',
    flowchartName: () => 'a flowchart',
    labelledConnection: (from: string, to: string, label: string) => `${from} > ${to}: ${label}`,
    sequenceName: () => 'a sequence',
  },
};

function answer(text: string): FakeNode {
  const container = new FakeNode('div');
  container.append(new FakeNode('#text', text));
  container.dataset.answerRich = 'waiting';
  return container;
}

function panel(waiting: FakeNode[] = []) {
  const post = vi.fn<(id: string, payload: { id: number; text: string }) => void>();
  let listener: (reply: unknown) => void = () => undefined;
  const extras: { renderAnswer?: (container: FakeNode) => void } & Record<string, unknown> = {
    on: (_id: string, next: (reply: unknown) => void) => {
      listener = next;
    },
    post,
  };
  const labels = new FakeNode('div');
  Object.assign(labels.dataset, {
    formula: 'formula',
    inWords: 'in words',
    showAnswerSource: 'as written',
    showSource: 'source',
    table: 'table',
  });
  const document = {
    createElement: (tag: string) => new FakeNode(tag),
    createElementNS: (_space: string, tag: string) => new FakeNode(tag),
    createTextNode: (text: string) => new FakeNode('#text', text),
    querySelector: () => labels,
    querySelectorAll: () => waiting,
  };
  runInNewContext(SCRIPT, { document, window: { clawExtras: extras } });
  return {
    post,
    render: (container: FakeNode) => extras.renderAnswer?.(container),
    reply: (payload: unknown) => {
      listener(payload);
    },
    replyLast: () => {
      const request = post.mock.lastCall?.[1];
      if (request === undefined) throw new Error('nothing was asked');
      const parts = answerRichParts(request.text, options);
      listener({ id: request.id, parts, direction: answerDirection(parts) });
    },
  };
}

const DIAGRAM = 'See:\n```mermaid\ngraph TD\nA["<b>One</b>"]-->B\n```\nDone.';

describe('answer-rich.js', () => {
  it('draws a named picture with a text alternative and its source', () => {
    const container = answer(DIAGRAM);
    const view = panel();
    view.render(container);
    expect(view.post).toHaveBeenCalledWith('answer-rich', { id: 1, text: DIAGRAM });
    view.replyLast();

    const nodes = container.all();
    const svg = nodes.find(({ tag }) => tag === 'svg');
    expect(svg?.attributes).toMatchObject({ 'aria-label': 'a flowchart', role: 'img' });
    expect(nodes.filter(({ tag }) => tag === 'li').map((node) => node.textContent)).toEqual([
      '<b>One</b>',
      'B',
      '<b>One</b> > B',
    ]);
    const source = nodes.filter(({ tag }) => tag === 'details').at(-1);
    expect(source?.textContent).toBe('source');
    if (source === undefined) throw new Error('no source');
    source.open = true;
    source.listeners.toggle?.();
    expect(source.textContent).toContain('A["<b>One</b>"]-->B');
    expect(container.firstChild?.textContent).toBe('See:');
  });

  it('creates no link, script, image, style or event attribute from diagram text', () => {
    const container = answer(
      '```mermaid\ngraph TD\nA["<script>x</script>"]-->B["[x](javascript:y)"]\nclick A "https://evil.example"\n```',
    );
    const view = panel();
    view.render(container);
    view.replyLast();

    const nodes = container.all();
    expect(nodes.some(({ tag }) => tag === 'svg')).toBe(true);
    expect(
      nodes.filter(({ tag }) => /^(?:a|script|img|image|style|use|foreignObject)$/u.test(tag)),
    ).toEqual([]);
    const names = nodes.flatMap(({ attributes }) => Object.keys(attributes));
    expect(names.filter((name) => /^on|href|style|src/u.test(name))).toEqual([]);
  });

  it('refuses shapes, tones, tags and attributes outside its lists', () => {
    const container = answer('$$x$$');
    const view = panel();
    view.render(container);
    view.reply({
      id: 1,
      parts: [
        {
          description: [],
          kind: 'diagram',
          name: 'n',
          picture: {
            height: 1,
            shapes: [
              { kind: 'script', text: 'x' },
              { kind: 'constructor' },
              { d: 'M0 0', kind: 'path', tone: 'evil' },
            ],
            width: 1,
            x: 0,
            y: 0,
          },
          source: 's',
        },
        {
          display: true,
          kind: 'math',
          nodes: [{ tag: 'maction' }, { attributes: { href: 'x' }, tag: 'mi', text: 'x' }],
          source: 'x',
        },
      ],
    });

    const nodes = container.all();
    expect(nodes.some(({ tag }) => ['constructor', 'maction', 'script'].includes(tag))).toBe(false);
    expect(nodes.find(({ tag }) => tag === 'path')?.attributes).toEqual({ d: 'M0 0' });
    expect(nodes.find(({ tag }) => tag === 'mi')?.attributes).toEqual({});
  });

  it('draws a formula in its sentence and offers the whole answer as written', () => {
    const container = answer('So \\(x^2\\) grows.');
    const view = panel();
    view.render(container);
    view.replyLast();

    const math = container.children[1];
    expect(math?.tag).toBe('math');
    expect(math?.attributes).toMatchObject({ alttext: 'x^2', display: 'inline' });
    expect(container.children.at(-1)?.textContent).toBe('as written');
  });

  it('leaves the answer alone when it changed, when nothing is drawn, and when a reply is broken', () => {
    const view = panel();
    const changed = answer(DIAGRAM);
    view.render(changed);
    if (changed.firstChild !== undefined) changed.firstChild.data = 'New text';
    view.replyLast();
    expect(changed.textContent).toBe('New text');

    const plain = answer('$$ $$');
    view.render(plain);
    view.replyLast();
    expect(plain.textContent).toBe('$$ $$');

    const broken = answer(DIAGRAM);
    view.render(broken);
    view.reply({ id: 3, parts: [{ kind: 'diagram' }] });
    view.reply({ id: 99, parts: [] });
    view.reply(null);
    expect(broken.textContent).toBe(DIAGRAM);
  });

  it('draws answers that finished before it loaded', () => {
    const container = answer(DIAGRAM);
    const view = panel([container]);

    expect(view.post).toHaveBeenCalledTimes(1);
    expect(container.dataset.answerRich).toBeUndefined();
  });
});

describe('answer-rich.js with tables and links', () => {
  function drawn(text: string): { container: FakeNode; view: ReturnType<typeof panel> } {
    const container = answer(text);
    const view = panel();
    view.render(container);
    view.replyLast();
    return { container, view };
  }

  it('draws a table as a table, with its direction on the table, its box and every cell', () => {
    const { container } = drawn('| الاسم | Size |\n|---|--:|\n| النموذج الأول | 7B |');

    const nodes = container.all();
    for (const tag of ['table', 'thead', 'tbody', 'tr', 'th', 'td']) {
      expect(
        nodes.some((node) => node.tag === tag),
        tag,
      ).toBe(true);
    }
    const box = nodes.find((node) => node.className === 'rich-canvas rich-block');
    expect(box?.dir).toBe('rtl');
    expect(box?.attributes).toMatchObject({ 'aria-label': 'table', role: 'group' });
    expect(nodes.find((node) => node.tag === 'table')?.dir).toBe('rtl');
    const cells = nodes.filter((node) => node.tag === 'td');
    expect(cells.map((cell) => [cell.textContent, cell.dir, cell.className])).toEqual([
      ['النموذج الأول', 'rtl', 'rich-align-start'],
      ['7B', 'ltr', 'rich-align-end'],
    ]);
    expect(container.dataset.answerMarkdown).toBe('true');
  });

  it('draws a link with no address to follow, and asks the host to open it', () => {
    const { container, view } = drawn('Read [the guide](https://example.com/a?b=1) now.');

    const link = container.all().find((node) => node.tag === 'a');
    if (link === undefined) throw new Error('no link');
    expect(link.textContent).toBe('the guide');
    expect(link.attributes).toEqual({ role: 'link' });
    expect([link.title, link.tabIndex, link.dir]).toEqual(['https://example.com/a?b=1', 0, 'ltr']);
    const preventDefault = vi.fn();
    link.listeners.click?.({ preventDefault });
    link.listeners.keydown?.({ key: 'a', preventDefault });
    link.listeners.keydown?.({ key: 'Enter', preventDefault });
    expect(preventDefault).toHaveBeenCalledTimes(2);
    expect(view.post.mock.calls.slice(1)).toEqual([
      ['answer-rich', { open: 'https://example.com/a?b=1' }],
      ['answer-rich', { open: 'https://example.com/a?b=1' }],
    ]);
  });

  it('gives an Arabic answer its own direction, also when it opens with a Latin name', () => {
    const { container } = drawn('Epic رسمياً ويعلن نهاية الحقبة\n\nThis line is English.');

    expect(container.dir).toBe('rtl');
    const paragraphs = container.all().filter((node) => node.tag === 'p');
    expect(paragraphs.map((node) => node.dir)).toEqual(['rtl', 'ltr']);
  });

  it('keeps every marker on the side of its list and isolates an item that reads the other way', () => {
    const { container } = drawn('- الأول هنا\n- the second item\n- الثالث هنا');

    const rows = container.all().filter((node) => node.tag === 'li');
    expect(rows.map((row) => row.dir)).toEqual(['rtl', 'rtl', 'rtl']);
    expect(rows[1]?.children.map((node) => [node.tag, node.dir])).toEqual([['bdi', 'ltr']]);
    expect(rows[1]?.textContent).toBe('the second item');
  });

  it('ignores a direction or an alignment outside its lists', () => {
    const container = answer('$$x$$');
    const view = panel();
    view.render(container);
    view.reply({
      id: 1,
      direction: 'sideways',
      parts: [
        {
          align: ['left" onclick="x'],
          direction: 'up',
          head: [{ children: [{ kind: 'text', text: 'h' }], direction: 'evil' }],
          kind: 'table',
          rows: [],
        },
      ],
    });

    const nodes = container.all();
    expect(container.dir).toBe('');
    expect(nodes.filter((node) => node.dir !== '')).toEqual([]);
    expect(nodes.find((node) => node.tag === 'th')?.className).toBe('rich-align-start');
  });
});

describe('chat.js', () => {
  it('sends tables, links and right-to-left answers to the panel renderer', () => {
    const chat = readFileSync(join(MEDIA, 'chat.js'), 'utf8');
    const written = /const DRAWABLE_ANSWER_PATTERN =\n\s*\/(.*)\/mu;/u.exec(chat)?.[1];
    const drawable = new RegExp(written ?? '(?!)', 'mu');

    for (const text of ['see https://x.dev', 'a | b\n--- | ---', 'مرحبا', 'שלום', '| a |']) {
      expect(drawable.test(text), text).toBe(true);
    }
    for (const text of ['Plain words.', 'Привет, 你好, 2 - 3.']) {
      expect(drawable.test(text), text).toBe(false);
    }
  });

  it('hands over finished and stopped assistant answers only, and copies what the answer said', () => {
    const chat = readFileSync(join(MEDIA, 'chat.js'), 'utf8');

    expect(chat).toContain("if (role === 'assistant') drawFinishedAnswer(body);");
    expect(chat).toContain('answerSources.get(body) ?? body.textContent');
    expect(chat.match(/drawFinishedAnswer\(/gu)).toHaveLength(6);
  });
});

describe('answer-rich.js with Markdown', () => {
  it('creates only its own elements and keeps every word as text', () => {
    const container = answer(
      '# T\n- `<script>x</script>` **[x](javascript:y)** \\(x^2\\)\n\n2. two',
    );
    const view = panel();
    view.render(container);
    view.replyLast();

    const nodes = container.all();
    const tags = new Set(nodes.map(({ tag }) => tag));
    for (const tag of ['p', 'ul', 'ol', 'li', 'code', 'strong']) expect(tags).toContain(tag);
    expect([...tags]).not.toContain('script');
    expect(nodes.find(({ tag }) => tag === 'code')?.textContent).toBe('<script>x</script>');
    expect(nodes.find(({ tag }) => tag === 'ol')?.attributes).toEqual({ start: '2' });
    expect(container.children.at(-1)?.textContent).toBe('as written');
    expect(container.dataset.answerMarkdown).toBe('true');
  });
});

describe('question card direction', () => {
  it.each([
    ['Python أم لغة أخرى؟', 'rtl'],
    ['React گزینهٔ بهتری است', 'rtl'],
    ['Deploy to the Cairo (القاهرة) region today, as planned before', 'ltr'],
    ['各引擎的速度', 'ltr'],
    ['25.5 %', 'auto'],
  ])('reads %s as %s', (words, side) => {
    const extras: { textDirection?: (text: string) => string } & Record<string, unknown> = {
      on: () => undefined,
      post: () => undefined,
    };
    const document = { querySelector: () => undefined, querySelectorAll: () => [] };
    runInNewContext(SCRIPT, { document, window: { clawExtras: extras } });
    expect(extras.textDirection?.(words)).toBe(side);
  });
});
