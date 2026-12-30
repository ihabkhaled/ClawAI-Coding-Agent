import { beforeEach, describe, expect, it, vi } from 'vitest';

const openExternal = vi.hoisted(() => vi.fn(async () => true));

vi.mock('vscode', () => ({
  Uri: { parse: (value: string) => ({ value }) },
  env: { openExternal },
  l10n: { t: (message: string) => message },
}));

import { answerDirection } from '../../src/core/answer-direction';
import { bareAddress, safeAnswerLink } from '../../src/core/answer-link';
import { markdownParts } from '../../src/core/answer-markdown';
import {
  ANSWER_TABLE_MAX_COLUMNS,
  ANSWER_TABLE_MAX_ROWS,
} from '../../src/core/answer-markdown.constants';
import { answerRichParts } from '../../src/core/answer-rich-view';
import { registerAnswerRich } from '../../src/services/features/answer-rich-feature';

import type { AnswerRichPart } from '../../src/core/answer-rich-view.types';
import type { FeatureHost } from '../../src/services/feature-host.types';
import type { ChatExtraHandler } from '../../src/webview/chat-extras.types';

const options = {
  now: () => 0,
  wording: {
    connection: () => '',
    chartName: () => '',
    flowchartName: () => '',
    labelledConnection: () => '',
    sequenceName: () => '',
  },
};

const words = (parts: readonly AnswerRichPart[]): string =>
  parts
    .map((part) => {
      if (part.kind === 'text' || part.kind === 'code') return part.text;
      if (part.kind === 'link' || part.kind === 'strong' || part.kind === 'paragraph') {
        return words(part.children);
      }
      return `[${part.kind}]`;
    })
    .join('');

function tables(text: string): Extract<AnswerRichPart, { kind: 'table' }>[] {
  return markdownParts(text, []).flatMap((part) => (part.kind === 'table' ? [part] : []));
}

function cells(text: string): readonly (readonly string[])[] {
  const [table] = tables(text);
  if (table === undefined) return [];
  return [table.head, ...table.rows].map((row) => row.map((cell) => words(cell.children)));
}

function links(text: string): readonly (readonly [string, string])[] {
  const found: [string, string][] = [];
  const walk = (parts: readonly AnswerRichPart[]): void => {
    for (const part of parts) {
      if (part.kind === 'link') found.push([words(part.children), part.href]);
      if (part.kind === 'paragraph' || part.kind === 'strong') walk(part.children);
    }
  };
  walk(markdownParts(text, []));
  return found;
}

describe('tables', () => {
  it('reads a header, the alignments and the rows, with or without outer pipes', () => {
    const [table] = tables('| a | b | c |\n|:--|:-:|--:|\n| 1 | **2** | `3` |');
    expect(table?.align).toEqual(['start', 'center', 'end']);
    expect(cells('a | b\n--- | ---\n1 | 2\n\nafter')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
    expect(markdownParts('Intro\na | b\n--|--\n1 | 2', []).map(({ kind }) => kind)).toEqual([
      'paragraph',
      'table',
    ]);
  });

  it('keeps an escaped pipe in its cell, pads short rows and drops no word of a long one', () => {
    expect(cells('| a | b |\n|---|---|\n| x \\| y |\n| 1 | 2 | 3 |')).toEqual([
      ['a', 'b'],
      ['x | y', ''],
      ['1', '2 | 3'],
    ]);
  });

  it('ends at a blank line or the next block', () => {
    const kinds = markdownParts('| a |\n|---|\n| 1 |\n- x | y\n## t | u', []).map(
      ({ kind }) => kind,
    );
    expect(kinds).toEqual(['table', 'list', 'heading']);
  });

  it('lays a table out inside a list item', () => {
    const [list] = markdownParts('- Sizes:\n  | a |\n  |---|\n  | 1 |\n- Done', []);
    expect(list).toMatchObject({
      items: [
        { children: [{ text: 'Sizes:' }, { kind: 'table' }] },
        { children: [{ text: 'Done' }] },
      ],
    });
  });

  it('shows a table past the caps as typed, and loses nothing', () => {
    const rows = `| a |\n|---|\n${'| 1 |\n'.repeat(ANSWER_TABLE_MAX_ROWS + 1)}`.trimEnd();
    expect(markdownParts(rows, [])).toEqual([{ kind: 'source', source: rows }]);
    const columns = ANSWER_TABLE_MAX_COLUMNS + 1;
    const wide = `${'|h'.repeat(columns)}|\n${'|-'.repeat(columns)}|`;
    expect(markdownParts(wide, [])).toEqual([{ kind: 'source', source: wide }]);
  });

  it('takes a line of dashes without a pipe, or with other cells, for no table', () => {
    expect(tables('a | b\n---')).toEqual([]);
    expect(tables('| a | b |\n|---|')).toEqual([]);
    expect(tables('a\n|---|x|')).toEqual([]);
  });
});

describe('links', () => {
  it('reads a labelled link, an image, an angle address and a bare one', () => {
    expect(
      links(
        '[docs](https://example.com/a_(b) "Title") ![cat](https://img.example/c.png) <http://a.dev/x> and https://b.dev/y?q=1.',
      ),
    ).toEqual([
      ['docs', 'https://example.com/a_(b)'],
      ['cat', 'https://img.example/c.png'],
      ['http://a.dev/x', 'http://a.dev/x'],
      ['https://b.dev/y?q=1', 'https://b.dev/y?q=1'],
    ]);
  });

  it('leaves the sentence its punctuation and brackets', () => {
    expect(links('(see https://en.wikipedia.org/wiki/A_(b)), https://c.dev/x!')).toEqual([
      ['https://en.wikipedia.org/wiki/A_(b)', 'https://en.wikipedia.org/wiki/A_(b)'],
      ['https://c.dev/x', 'https://c.dev/x'],
    ]);
  });

  it('never links a label to another address than its own', () => {
    expect(links('[https://bank.example](https://evil.example)')).toEqual([
      ['https://bank.example', 'https://evil.example/'],
    ]);
  });

  it('keeps anything that is not a web address as typed', () => {
    for (const text of [
      '[x](javascript:alert(1))',
      '[x](file:///etc/passwd)',
      '[x](command:workbench.action.terminal.new)',
      '[x](vscode://publisher.extension/run)',
      '[x](src/app.ts)',
      'https://user:pw@evil.example/',
      '[bank](https://bank.example@evil.example)',
      'https://a.example/\u202Egpj.exe',
      '`https://in.code.example`',
    ]) {
      expect(
        links(text).filter(([, href]) => !href.startsWith('https://a.example/')),
        text,
      ).toEqual([]);
    }
  });

  it('links nothing when an address carries on into letters it cannot hold', () => {
    for (const text of [
      'https://ar.wikipedia.org/wiki/القاهرة',
      'https://en.wikipedia.org/wiki/Montréal',
      'https://münchen.de',
    ]) {
      expect(links(text), text).toEqual([]);
    }
    expect(links('详见 https://a.dev的说明')).toEqual([['https://a.dev', 'https://a.dev/']]);
    expect(bareAddress('https://a.dev/x', 'ي')).toBeUndefined();
  });

  it('refuses an address that is too long, spaced or not absolute', () => {
    expect(safeAnswerLink(`https://a.dev/${'x'.repeat(2_000)}`)).toBeUndefined();
    expect(safeAnswerLink('https://a.dev/ x')).toBeUndefined();
    expect(safeAnswerLink('https:a.dev')).toBeUndefined();
    expect(safeAnswerLink('http://')).toBeUndefined();
    expect(safeAnswerLink('HTTPS://A.dev')).toBe('https://a.dev/');
    expect(links(`https://a.dev/${'x'.repeat(3_000)}`)).toEqual([]);
  });

  it('stays linear on hostile text', () => {
    const started = performance.now();
    for (const text of [
      '['.repeat(100_000),
      '[a](http://'.repeat(10_000),
      'http://'.repeat(20_000),
      `| a |\n|---|\n${'|'.repeat(100_000)}`,
      `https://a.dev/${')'.repeat(1_900)} `.repeat(100),
      `${'a|'.repeat(50_000)}\n${'-|'.repeat(50_000)}`,
    ]) {
      markdownParts(text, []);
    }
    expect(performance.now() - started).toBeLessThan(5_000);
  });
});

describe('the direction of a laid-out answer', () => {
  const parts = answerRichParts(
    '## الملخص\n\nEpic تعلن النهاية: [the guide](https://a.dev)\n\n| Model | الحجم |\n|---|---|\n| qwen | 7B |\n\n```js\nconst x = 1;\n```\n\n2026',
    options,
  );

  it('gives every block the direction of its own words, and code none', () => {
    expect(parts).toMatchObject([
      { direction: 'rtl', kind: 'heading' },
      {
        children: [{ kind: 'text' }, { direction: 'ltr', kind: 'link' }],
        direction: 'rtl',
        kind: 'paragraph',
      },
      {
        direction: 'rtl',
        head: [{ direction: 'ltr' }, { direction: 'rtl' }],
        kind: 'table',
      },
      { kind: 'source' },
      { kind: 'paragraph' },
    ]);
    expect(parts[3]).not.toHaveProperty('direction');
    expect(parts[4]).not.toHaveProperty('direction');
    expect(answerDirection(parts)).toBe('rtl');
  });

  it('lays out right-to-left prose that has no Markdown at all', () => {
    expect(answerRichParts('Epic رسمياً ويعلن نهاية الحقبة', options)).toMatchObject([
      { direction: 'rtl', kind: 'paragraph' },
    ]);
    expect(answerRichParts('Plain words only.', options)).toEqual([]);
  });
});

describe('opening a link from the panel', () => {
  beforeEach(() => openExternal.mockClear());

  function handler(): ChatExtraHandler {
    let registered: ChatExtraHandler | undefined;
    const on = (_id: string, listener: ChatExtraHandler): { dispose(): void } => {
      registered = listener;
      return { dispose: () => undefined };
    };
    registerAnswerRich({ chatView: { extras: { on } } } as unknown as FeatureHost);
    if (registered === undefined) throw new Error('no handler');
    return registered;
  }

  it('opens a web address outside the editor and replies nothing', async () => {
    const reply = vi.fn(async () => undefined);
    await handler()({ open: 'https://a.dev/x' }, { reply, sessionId: 's' });

    expect(openExternal.mock.calls).toEqual([[{ value: 'https://a.dev/x' }]]);
    expect(reply).not.toHaveBeenCalled();
  });

  it.each([
    { open: 'javascript:alert(1)' },
    { open: 'file:///etc/passwd' },
    { open: 'command:workbench.action.reloadWindow' },
    { open: 'https://user@evil.example' },
    { open: `https://a.dev/${'x'.repeat(2_000)}` },
    { open: 5 },
    { open: 'https://a.dev', extra: true },
  ])('opens nothing else, whatever the panel says: %#', async (payload) => {
    const reply = vi.fn(async () => undefined);
    await handler()(payload, { reply, sessionId: 's' });

    expect(openExternal).not.toHaveBeenCalled();
    expect(reply).not.toHaveBeenCalled();
  });

  it('sends the direction of the whole answer with its parts', async () => {
    const reply = vi.fn(async () => undefined);
    await handler()({ id: 1, text: 'مرحبا' }, { reply, sessionId: 's' });

    expect(reply).toHaveBeenCalledWith(expect.objectContaining({ direction: 'rtl', id: 1 }));
  });
});
