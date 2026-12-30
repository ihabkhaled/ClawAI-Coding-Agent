import { describe, expect, it } from 'vitest';

import { markdownParts } from '../../src/core/answer-markdown';

const strong = (text: string): boolean =>
  JSON.stringify(markdownParts(text, [])).includes('strong');

const kinds = (text: string): readonly string[] => markdownParts(text, []).map((part) => part.kind);

const words = (text: string): string => JSON.stringify(markdownParts(text, []));

describe('markdownParts bold', () => {
  it('bolds words that the stars hug', () => {
    for (const text of ['**bold**', 'a **bold** word', '(**bold**).', '这是**重要**的']) {
      expect(strong(text), text).toBe(true);
    }
  });

  it('leaves powers, globs and spaced stars as written', () => {
    for (const text of [
      '2**8 is 256 and 2**16',
      'src/** and test/**',
      '**/*.ts and **/*.js',
      'a ** b ** c',
    ]) {
      expect(strong(text), text).toBe(false);
    }
  });
});

describe('markdownParts fences in list items', () => {
  it('keeps a fenced block as code with its own indentation', () => {
    const text = '- Run:\n  ```js\n  if (a) {\n\n    b();\n  }\n  ```\n  then stop\n- Done';

    expect(markdownParts(text, [])).toEqual([
      {
        items: [
          {
            children: [
              { kind: 'text', text: 'Run:' },
              { kind: 'source', source: 'if (a) {\n\n  b();\n}' },
              { kind: 'text', text: 'then stop' },
            ],
            nested: false,
          },
          { children: [{ kind: 'text', text: 'Done' }], nested: false },
        ],
        kind: 'list',
        ordered: false,
        start: 1,
      },
    ]);
  });

  it('reads a fence that opens on the marker line, and one that never closes', () => {
    expect(markdownParts('1. ```\n   x = 1\n   ```', [])).toMatchObject([
      { items: [{ children: [{ kind: 'source', source: 'x = 1' }] }] },
    ]);
    expect(markdownParts('- a\n  ```\nnever closed', [])).toMatchObject([
      {
        items: [
          {
            children: [
              { kind: 'text', text: 'a' },
              { kind: 'source', source: 'never closed' },
            ],
          },
        ],
      },
    ]);
  });

  it('does not close an item fence on a line that carries a language', () => {
    const text = '- Run:\n  ```md\n  ```bash\n  ls\n  ```\n  done\n- Stop';
    const parts = markdownParts(text, []);
    const first = parts[0];
    const children = first?.kind === 'list' ? (first.items[0]?.children ?? []) : [];
    const code = children.find((part) => part.kind === 'source');

    // The bare line closes the block, so what follows it is text again.
    expect(code).toEqual({ kind: 'source', source: '```bash\nls' });
    expect(JSON.stringify(parts)).toContain('Stop');
    expect(kinds(text)).toEqual(['list']);
  });
});

describe('markdownParts fences that are only text', () => {
  it('keeps the text after an inline triple-backtick line', () => {
    const text = 'Run ```npm test``` and done.\nThen this paragraph stays.';

    expect(kinds(text)).not.toContain('source');
    expect(kinds(text)).toEqual(['paragraph']);
    expect(words(text)).toContain('Run');
    expect(words(text)).toContain('and done.');
    expect(words(text)).toContain('Then this paragraph stays.');
  });

  it('does not open a fence on a line whose language holds a backtick', () => {
    const text = '```a``` more\nstill text';
    const parts = markdownParts(text, []);

    expect(kinds(text)).toEqual(['paragraph']);
    expect(parts).toEqual([
      {
        children: [
          { kind: 'text', text: '``' },
          { kind: 'code', text: 'a' },
          { kind: 'text', text: '`` more\nstill text' },
        ],
        kind: 'paragraph',
      },
    ]);
  });

  it('does not close a fence on a line that carries a language', () => {
    const text = '````md\n```bash\nls -la\n```\nmore code\n````\nafter';

    expect(markdownParts(text, [])).toEqual([
      { kind: 'source', source: '```bash\nls -la\n```\nmore code' },
      { children: [{ kind: 'text', text: 'after' }], kind: 'paragraph' },
    ]);
  });
});

describe('markdownParts timing', () => {
  it('reads a long run of spaces after a marker in linear time', () => {
    const spaces = ' '.repeat(100_000);
    const started = performance.now();
    for (const marker of ['-', '1.', '#']) markdownParts(`${marker}${spaces}\u2028x`, []);

    expect(performance.now() - started).toBeLessThan(1_000);
  });
});

describe('markdownParts nested lists', () => {
  it('does not give a nested bullet a number of the ordered list around it', () => {
    expect(markdownParts('1. one\n   - sub\n2. two', [])).toMatchObject([
      {
        kind: 'list',
        ordered: true,
        items: [
          {
            children: [
              { text: 'one' },
              { kind: 'list', ordered: false, items: [{ children: [{ text: 'sub' }] }] },
            ],
          },
          { children: [{ text: 'two' }] },
        ],
      },
    ]);
  });
});

describe('markdownParts inline code holding backticks', () => {
  const codes = (text: string): readonly string[] =>
    [...words(text).matchAll(/"kind":"code","text":("(?:[^"\\]|\\.)*")/gu)].map(
      (match) => JSON.parse(match[1] ?? '""') as string,
    );

  it('reads a double-backtick span, without its padding spaces', () => {
    expect(codes('returns `` `${percent}%` `` beside `formatTemperature`.')).toEqual([
      '`${percent}%`',
      'formatTemperature',
    ]);
    expect(codes('use ``a`b`` here')).toEqual(['a`b']);
  });

  it('stays linear on a wall of backticks', () => {
    const started = Date.now();
    markdownParts(`${'`'.repeat(20_000)} ${'``a '.repeat(5_000)}`, []);
    expect(Date.now() - started).toBeLessThan(1_000);
  });
});
