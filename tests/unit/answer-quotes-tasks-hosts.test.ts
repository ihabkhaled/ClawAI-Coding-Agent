import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { disguisedHost } from '../../src/core/answer-link';
import { answerRichParts } from '../../src/core/answer-rich-view';

import type { AnswerRichPart, AnswerRichWording } from '../../src/core/answer-rich-view.types';

const options = { now: () => 0, wording: {} as AnswerRichWording };
const parts = (answer: string) => answerRichParts(answer, options);
const inline = (answer: string): readonly AnswerRichPart[] => {
  const [first] = parts(answer);
  return first !== undefined && 'children' in first ? first.children : [];
};

describe('italics and struck words', () => {
  it.each([
    ['*one*', 'emphasis'],
    ['_one_', 'emphasis'],
    ['~~one~~', 'deleted'],
  ])('reads %s', (written, kind) => {
    expect(inline(`say ${written} now`)[1]).toEqual({
      children: [{ kind: 'text', text: 'one' }],
      kind,
    });
  });

  it.each([
    'snake_case_name and __init__',
    '2*3*4 and 2 * 3 * 4',
    '*.ts,*.js in src/*.ts and lib/*.ts',
    'about ~5 or ~~~6',
    '*args and **kwargs',
    'path/_private_/file',
  ])('leaves %s as written', (written) => {
    const kinds = JSON.stringify(parts(written));
    expect(kinds).not.toContain('emphasis');
    expect(kinds).not.toContain('deleted');
  });
});

describe('quotes, rules and tasks', () => {
  it('reads a quote with a list and code in it, and ends it at the first line without the mark', () => {
    const [quote, after] = parts('> **Note**\n> - one\n>\n> ```js\n> a > b\n> ```\nAfter');

    expect(quote).toMatchObject({
      children: [{ kind: 'paragraph' }, { kind: 'list' }, { kind: 'source', source: 'a > b' }],
      kind: 'quote',
    });
    expect(after).toMatchObject({ kind: 'paragraph' });
  });

  it('stops at five quotes inside each other and never overflows', () => {
    const drawn = JSON.stringify(parts(`${'>'.repeat(100_000)} deep`));

    expect(drawn.split('"quote"')).toHaveLength(6);
  });

  it('gives an Arabic quote its own direction', () => {
    expect(parts('> مرحبا بكم')[0]).toMatchObject({ direction: 'rtl', kind: 'quote' });
  });

  it.each(['---', '***', '___'])('reads %s alone as a rule', (line) => {
    expect(parts(`a\n\n${line}\n\nb`)[1]).toEqual({ kind: 'rule' });
  });

  it('reads task boxes and leaves a link alone', () => {
    const [list] = parts('- [ ] buy\n- [x] **pay**\n- [x](https://a.test)\n- plain');
    const items = list?.kind === 'list' ? list.items : [];

    expect(items.map(({ task }) => task)).toEqual(['open', 'done', undefined, undefined]);
    expect(items[0]?.children).toEqual([{ kind: 'text', text: 'buy' }]);
  });

  it.each(['*a ', '_a ', '~~a ', '> ', '- [ ] ', '[a.b](https://c.test) '])(
    'stays quick on a wall of %j',
    (piece) => {
      const started = performance.now();
      parts(piece.repeat(Math.floor(200_000 / piece.length)));
      expect(performance.now() - started).toBeLessThan(5000);
    },
  );
});

describe('a link whose words name another address', () => {
  it.each([
    ['https://bank.test', 'https://evil.test/x', 'evil.test'],
    ['Go to bank.test now', 'https://evil.test:8443/', 'evil.test:8443'],
    ['“bank.test”', 'https://evil.test/', 'evil.test'],
    ['bank.test/evil.test', 'https://evil.test/', 'evil.test'],
    ['https://bank.test@evil.test', 'https://evil.test/', 'evil.test'],
    ['bank。test', 'https://evil.test/', 'evil.test'],
    ['ba\u200Bnk.test', 'https://evil.test/', 'evil.test'],
    ['\u0430pple.com', 'https://apple.com/', 'apple.com'],
    ['bank.test', 'https://bank.test.evil.test/', 'bank.test.evil.test'],
    ['10.0.0.1', 'https://10.0.0.2/', '10.0.0.2'],
  ])('%s -> %s says %s', (words, href, host) => {
    expect(disguisedHost(words, href)).toBe(host);
  });

  it.each([
    ['the docs', 'https://a.test/'],
    ['a.test', 'https://www.a.test/page'],
    ['https://a.test/index.html', 'https://a.test/index.html'],
    ['version 1.2.3', 'https://a.test/'],
    ['A.TEST.', 'https://a.test/'],
    ['wait...', 'https://a.test/'],
  ])('%s -> %s says nothing', (words, href) => {
    expect(disguisedHost(words, href)).toBeUndefined();
  });

  it('looks through bold and code inside the words', () => {
    expect(inline('[**bank**`.test`](https://evil.test)')[0]).toMatchObject({ host: 'evil.test' });
  });
});

it('the panel asks for a drawing of every new mark', () => {
  const script = readFileSync(join(__dirname, '../../media/chat.js'), 'utf8');
  const [, source] = /DRAWABLE_ANSWER_PATTERN =\s*\/(.+)\/mu;/u.exec(script) ?? [];
  const pattern = new RegExp(source ?? '(?!)', 'mu');

  for (const answer of ['*a*', 'say _a_', '~~a~~', '> a', 'a\n---\nb', '- [ ] a']) {
    expect(pattern.test(answer), answer).toBe(true);
  }
  expect(pattern.test('Plain words, snake_case and 2 * 3.')).toBe(false);
});
