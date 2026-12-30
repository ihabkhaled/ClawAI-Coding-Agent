import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...values: unknown[]) =>
      message.replace(/\{(\d)\}/gu, (_, index: string) => String(values[Number(index)])),
  },
}));

import { parseAnswerRichBlocks } from '../../src/core/answer-rich-blocks';
import { answerRichParts } from '../../src/core/answer-rich-view';
import { ANSWER_RICH_MAX_BLOCKS } from '../../src/core/answer-rich-view.constants';
import { registerAnswerRich } from '../../src/services/features/answer-rich-feature';
import { answerRichExtra } from '../../src/webview/extras/answer-rich-extra';

import type { AnswerRichWording } from '../../src/core/answer-rich-view.types';
import type { FeatureHost } from '../../src/services/feature-host.types';
import type { ChatExtraHandler } from '../../src/webview/chat-extras.types';

const wording: AnswerRichWording = {
  connection: (from, to) => `${from} > ${to}`,
  chartName: (values) => `chart ${String(values)}`,
  flowchartName: (steps, links) => `flowchart ${String(steps)}/${String(links)}`,
  labelledConnection: (from, to, label) => `${from} > ${to}: ${label}`,
  sequenceName: (people, messages) => `sequence ${String(people)}/${String(messages)}`,
};
const options = { now: () => 0, wording };

describe('answerRichParts', () => {
  it('draws a diagram and a formula between the text around them', () => {
    const parts = answerRichParts(
      'Look:\n```mermaid\ngraph TD\nA-->|go|B\n```\nand \\(x^2\\) and\n$$y=1$$\nend',
      options,
    );

    expect(parts.map(({ kind }) => kind)).toEqual([
      'text',
      'diagram',
      'text',
      'math',
      'text',
      'math',
      'text',
    ]);
    expect(parts[0]).toEqual({ kind: 'text', text: 'Look:' });
    expect(parts[1]).toMatchObject({
      description: ['A', 'B', 'A > B: go'],
      name: 'flowchart 2/1',
      source: 'graph TD\nA-->|go|B',
    });
    expect(parts[3]).toMatchObject({ display: false, source: 'x^2' });
    expect(parts[5]).toMatchObject({ display: true, source: 'y=1' });
    expect(parts[6]).toEqual({ kind: 'text', text: 'end' });
  });

  it('shows the source of a block it does not draw, and leaves an inline one in its sentence', () => {
    const parts = answerRichParts('```mermaid\npie\n"a": 1\n```\nthen \\(\\foo{x}\\) end', options);

    expect(parts).toEqual([
      { kind: 'source', source: 'pie\n"a": 1' },
      { kind: 'text', text: 'then ' },
      { kind: 'text', text: '\\(\\foo{x}\\)' },
      { kind: 'text', text: ' end' },
    ]);
  });

  it('changes nothing in an answer without anything to draw', () => {
    expect(answerRichParts('Costs $5.', options)).toEqual([]);
    expect(answerRichParts('A pattern \\(\\d+\\) here', options)).toEqual([]);
  });

  it('stops drawing past the block and time limits', () => {
    const many = '$$x=1$$\n'.repeat(ANSWER_RICH_MAX_BLOCKS + 1);
    const drawn = answerRichParts(many, options).filter(({ kind }) => kind === 'math');
    expect(drawn).toHaveLength(ANSWER_RICH_MAX_BLOCKS);

    let clock = 0;
    const slow = { now: () => (clock += 200), wording };
    expect(answerRichParts('$$x=1$$\n$$x=2$$', slow).map(({ kind }) => kind)).toEqual([
      'math',
      'text',
      'source',
    ]);
  });
});

describe('parseAnswerRichBlocks code fences', () => {
  const kinds = (markdown: string): string[] =>
    parseAnswerRichBlocks(markdown).segments.map(({ kind }) => kind);

  it('does not close a fence on a line that carries a language', () => {
    expect(kinds('```md\n```bash\n$$y=1$$\n```\nafter')).toEqual(['text']);
  });

  it('closes on a longer CRLF fence and leaves no backtick behind', () => {
    expect(kinds('```\r\nls\r\n````\r\n$$y=1$$ `x`')).toEqual(['text', 'math-block', 'text']);
  });
});

describe('registerAnswerRich', () => {
  function register(): ChatExtraHandler {
    const handlers: ChatExtraHandler[] = [];
    const on = (id: string, listener: ChatExtraHandler): { dispose(): void } => {
      expect(id).toBe('answer-rich');
      handlers.push(listener);
      return { dispose: () => undefined };
    };
    registerAnswerRich({ chatView: { extras: { on } } } as unknown as FeatureHost);
    const [handler] = handlers;
    if (handler === undefined) throw new Error('no handler');
    return handler;
  }

  it('answers with the parts and the id it was asked with', async () => {
    const reply = vi.fn(async () => undefined);
    await register()(
      { id: 7, text: '```mermaid\ngraph TD\nA-->B\n```' },
      { reply, sessionId: 's' },
    );

    expect(reply).toHaveBeenCalledTimes(1);
    expect(reply).toHaveBeenCalledWith({
      id: 7,
      parts: [
        expect.objectContaining({
          description: ['A', 'B', 'A leads to B'],
          kind: 'diagram',
          name: 'Flowchart. Steps: 2. Links: 1.',
        }),
      ],
    });
  });

  it.each([
    null,
    { text: 'x' },
    { id: -1, text: 'x' },
    { id: 1, text: 5 },
    { extra: true, id: 1, text: 'x' },
    { id: 1, text: 'x'.repeat(200_001) },
  ])('drops a request it cannot read: %#', async (payload) => {
    const reply = vi.fn(async () => undefined);
    await register()(payload, { reply, sessionId: 's' });

    expect(reply).not.toHaveBeenCalled();
  });
});

describe('answerRichExtra', () => {
  it('carries translated labels and nothing visible', () => {
    const markup = answerRichExtra.markup?.((message) => `[${message}]`) ?? '';

    expect(markup).toContain('id="answerRich" hidden');
    expect(markup).toContain('data-show-source="[Show source]"');
    expect(markup).not.toMatch(/style=|<script/u);
  });
});

describe('answerRichParts with Markdown', () => {
  it('lays out headings, paragraphs, inline code, bold and lists', () => {
    const parts = answerRichParts(
      '## Fix\nThe **`ping`** ran early.\n\n- Moved `it`\n  twice\n  - nested\n\n3. Three\n4) Four',
      options,
    );

    expect(parts.map(({ kind }) => kind)).toEqual(['heading', 'paragraph', 'list', 'list']);
    expect(parts[1]).toMatchObject({
      children: [
        { kind: 'text', text: 'The ' },
        { children: [{ kind: 'code', text: 'ping' }], kind: 'strong' },
        { kind: 'text', text: ' ran early.' },
      ],
    });
    expect(parts[2]).toMatchObject({
      items: [{ children: [{}, {}, {}, { kind: 'list', ordered: false }] }],
      ordered: false,
    });
    expect(parts[3]).toMatchObject({ ordered: true, start: 3 });
  });

  it('keeps fences as code, lays tables out and draws formulas around them', () => {
    const parts = answerRichParts(
      'Run \\(x^2\\):\n```sh\necho "**no**"\n```\n| a |\n|---|\n$$x=1$$\n```\nnever closed',
      options,
    );

    expect(parts.map(({ kind }) => kind)).toEqual([
      'paragraph',
      'source',
      'table',
      'math',
      'source',
    ]);
    expect(parts[0]).toMatchObject({
      children: [{ kind: 'text' }, { display: false, kind: 'math' }, { kind: 'text' }],
    });
    expect(parts[1]).toEqual({ kind: 'source', source: 'echo "**no**"' });
    expect(parts[4]).toEqual({ kind: 'source', source: 'never closed' });
  });

  it('leaves markup as words and plain prose alone', () => {
    expect(answerRichParts('<img src=x onerror=y> **<b>**', options)).toEqual([
      {
        children: [
          { kind: 'text', text: '<img src=x onerror=y> ' },
          { children: [{ kind: 'text', text: '<b>' }], kind: 'strong' },
        ],
        direction: 'ltr',
        kind: 'paragraph',
      },
    ]);
    expect(answerRichParts('Plain words.\n\nMore of them, 2 * 3.', options)).toEqual([]);
    expect(answerRichParts(`A \u00000\u0000 b`, options)).toEqual([]);
  });
});

describe('a formula where the answer shows source', () => {
  const sources = (answer: string): readonly string[] =>
    answerRichParts(answer, {
      now: () => 0,
      wording: {
        chartName: () => '',
        flowchartName: () => '',
        sequenceName: () => '',
        connection: () => '',
        labelledConnection: () => '',
      },
    }).flatMap((part) => (part.kind === 'source' ? [part.source] : []));

  it('stays as typed in a pipe block that is no table, and in a tilde fence', () => {
    expect(sources('| a | b |\n| \\(x^2\\) | $$y=1$$ |')).toEqual([
      '| a | b |\n| \\(x^2\\) | $$y=1$$ |',
    ]);
    expect(sources('## T\n~~~\ncost \\(x^2\\) $$y=1$$\n~~~')).toEqual(['cost \\(x^2\\) $$y=1$$']);
  });
});
