import { describe, expect, it } from 'vitest';

import { markdownParts } from '../../src/core/answer-markdown';

const strong = (text: string): boolean =>
  JSON.stringify(markdownParts(text, [])).includes('strong');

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
});

describe('markdownParts timing', () => {
  it('reads a long run of spaces after a marker in linear time', () => {
    const spaces = ' '.repeat(100_000);
    const started = performance.now();
    for (const marker of ['-', '1.', '#']) markdownParts(`${marker}${spaces}\u2028x`, []);

    expect(performance.now() - started).toBeLessThan(1_000);
  });
});
