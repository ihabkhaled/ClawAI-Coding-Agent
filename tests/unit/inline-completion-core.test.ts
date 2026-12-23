import { describe, expect, it } from 'vitest';

import { completionText } from '../../src/core/inline-completion-answer';
import {
  InlineCompletionBackoff,
  localDay,
  usageOn,
} from '../../src/core/inline-completion-budget';
import { InlineCompletionCache } from '../../src/core/inline-completion-cache';
import {
  completionPrompt,
  completionWindow,
  holdsSecret,
} from '../../src/core/inline-completion-window';
import {
  INLINE_AFTER_LIMIT,
  INLINE_ANSWER_LINES,
  INLINE_BACKOFF_FIRST_MS,
  INLINE_BACKOFF_LONGEST_MS,
  INLINE_BEFORE_LIMIT,
  INLINE_CACHE_AGE_MS,
  INLINE_FILE_LIMIT,
  INLINE_LINE_LIMIT,
  INLINE_NOTHING,
} from '../../src/core/inline-completion.constants';

import type { InlineCompletionWindow } from '../../src/core/inline-completion.types';

function windowAt(before: string, after = ''): InlineCompletionWindow {
  const window = completionWindow(before + after, before.length);
  if (typeof window === 'string') throw new Error(`refused: ${window}`);
  return window;
}

describe('completionWindow', () => {
  it('takes the code on both sides of the cursor with plain line ends', () => {
    const window = windowAt('a\r\nb = ', ';\r\nc');
    expect(window).toEqual({ before: 'a\nb = ', after: ';\nc', offset: 6 });
  });

  it('stays inside its limits and cuts only at whole lines', () => {
    const line = 'const value = 1;\n';
    const window = windowAt(line.repeat(1_000), `\n${line.repeat(1_000)}`);

    expect(window.before.length).toBeLessThanOrEqual(INLINE_BEFORE_LIMIT);
    expect(window.after.length).toBeLessThanOrEqual(INLINE_AFTER_LIMIT);
    expect(window.before.startsWith('const value')).toBe(true);
    expect(window.after.endsWith('= 1;')).toBe(true);
    expect(window.offset).toBe(line.length * 1_000);
  });

  it.each([
    ['too-large', 'a'.repeat(INLINE_FILE_LIMIT + 1), 1],
    ['binary', 'a\0b ', 4],
    ['empty', '\n\nlet a', 1],
    ['mid-word', 'const value', 8],
    ['line-too-long', `${'a'.repeat(INLINE_LINE_LIMIT + 1)};`, INLINE_LINE_LIMIT + 1],
  ])('refuses %s', (reason, text, cursor) => {
    expect(completionWindow(text, cursor)).toBe(reason);
  });
});

describe('holdsSecret', () => {
  const armor = ['-----BEGIN', 'PRIVATE KEY-----'].join(' ');

  it('passes ordinary code', () => {
    const before = 'export function add(a: number, b: number) {\n  return ';
    expect(holdsSecret(before, windowAt(before))).toBe(false);
  });

  it('refuses the whole file when a key is far from the cursor', () => {
    const text = `${armor}\n${'// filler\n'.repeat(1_000)}let a = `;
    const window = windowAt(text);

    expect(window.before).not.toContain('BEGIN');
    expect(holdsSecret(text, window)).toBe(true);
  });

  it('sees a key on a line that starts like a diff header', () => {
    const text = `++ ${armor}\nlet a = `;
    expect(holdsSecret(text, windowAt(text))).toBe(true);
  });

  it('refuses while a password is being typed', () => {
    const before = `const ${['pass', 'word'].join('')} = "abc`;
    expect(holdsSecret(`${before}"`, windowAt(before, '"'))).toBe(true);
  });
});

describe('completionPrompt', () => {
  it('masks a named value and keeps the language id to plain characters', () => {
    const name = ['pass', 'word'].join('');
    const prompt = completionPrompt('type\nscript', windowAt(`${name} = "abc"\nlet a = `));

    expect(prompt).toContain('[REDACTED]');
    expect(prompt).not.toContain('"abc"');
    expect(prompt).toContain('Language: typescript');
  });
});

describe('completionText', () => {
  it('unwraps a fenced answer and drops the words around it', () => {
    const answer = 'Here you go:\n```ts\na + b;\n```\nHope it helps.';
    expect(completionText(answer, windowAt('return '), 'typescript')).toBe('a + b;');
  });

  it('keeps a fence that belongs to a Markdown document', () => {
    const answer = 'Run this:\n```sh\nls\n```';
    expect(completionText(answer, windowAt('# Title\n'), 'markdown')).toBe(answer);
  });

  it('drops the repeated start of the line and the repeated code after the cursor', () => {
    const window = windowAt('  const sum = add(', ');\n}');
    expect(completionText('const sum = add(a, b);\n}', window, 'typescript')).toBe('a, b');
  });

  it('does not repeat the indentation of an empty line', () => {
    expect(completionText('\n  return a;', windowAt('f() {\n  '), 'typescript')).toBe('return a;');
  });

  it('keeps a closing bracket the answer opened itself', () => {
    expect(completionText('foo()', windowAt('bar(', ')'), 'typescript')).toBe('foo()');
  });

  it('limits the number of lines', () => {
    const text = completionText('x;\n'.repeat(100), windowAt('a;\n'), 'typescript');
    expect(text.split('\n')).toHaveLength(INLINE_ANSWER_LINES);
  });

  it.each([
    ['nothing to add', INLINE_NOTHING],
    ['a masked value', 'connect("[REDACTED]")'],
    ['a direction-changing character', `a${String.fromCharCode(0x202e)}b`],
    ['a terminal sequence', `a${String.fromCharCode(27)}[31mb`],
    ['only blank text', '\n  \n'],
  ])('offers nothing for %s', (_name, answer) => {
    expect(completionText(answer, windowAt('let a = '), 'typescript')).toBe('');
  });
});

describe('InlineCompletionCache', () => {
  const key = (window: InlineCompletionWindow, document = 'file:///a.ts', modelKey = 'P:m') => ({
    document,
    modelKey,
    window,
  });

  it('serves the rest of an answer while the user types it', () => {
    const cache = new InlineCompletionCache();
    cache.remember(key(windowAt('let a = ', ';')), 'compute()', 0);

    expect(cache.find(key(windowAt('let a = ', ';')), 1)).toBe('compute()');
    expect(cache.find(key(windowAt('let a = com', ';')), 1)).toBe('pute()');
    expect(cache.find(key(windowAt('let a = cat', ';')), 1)).toBeUndefined();
    expect(cache.find(key(windowAt('let a = compute()', ';')), 1)).toBeUndefined();
  });

  it('keeps files, models and later code apart', () => {
    const cache = new InlineCompletionCache();
    const window = windowAt('let a = ', ';');
    cache.remember(key(window), 'one', 0);

    expect(cache.find(key(window, 'file:///b.ts'), 1)).toBeUndefined();
    expect(cache.find(key(window, 'file:///a.ts', 'P:other'), 1)).toBeUndefined();
    expect(cache.find(key(windowAt('let a = ', ')')), 1)).toBeUndefined();
  });

  it('remembers that there was nothing to add, and forgets with age or on request', () => {
    const cache = new InlineCompletionCache();
    const entry = key(windowAt('let a = '));
    cache.remember(entry, '', 0);

    expect(cache.find(entry, 1)).toBe('');
    expect(cache.find(entry, INLINE_CACHE_AGE_MS + 1)).toBeUndefined();
    cache.clear();
    expect(cache.find(entry, 1)).toBeUndefined();
  });
});

describe('daily use and back-off', () => {
  it('counts only the same local day and ignores a broken stored value', () => {
    const day = localDay(new Date(2026, 0, 5, 23, 59));

    expect(day).toBe('2026-01-05');
    expect(usageOn({ day, count: 7 }, day).count).toBe(7);
    expect(usageOn({ day: '2026-01-04', count: 7 }, day).count).toBe(0);
    expect(usageOn({ day, count: -5 }, day).count).toBe(0);
    expect(usageOn('nonsense', day)).toEqual({ day, count: 0 });
  });

  it('waits longer after each failure, up to a limit, until a success', () => {
    const backoff = new InlineCompletionBackoff();
    backoff.failed(0);
    expect(backoff.waiting(INLINE_BACKOFF_FIRST_MS - 1)).toBe(true);
    expect(backoff.waiting(INLINE_BACKOFF_FIRST_MS)).toBe(false);
    backoff.failed(0);
    expect(backoff.waiting(INLINE_BACKOFF_FIRST_MS)).toBe(true);
    for (let index = 0; index < 50; index += 1) backoff.failed(0);
    expect(backoff.waiting(INLINE_BACKOFF_LONGEST_MS - 1)).toBe(true);
    expect(backoff.waiting(INLINE_BACKOFF_LONGEST_MS)).toBe(false);
    backoff.failed(0);
    backoff.reset();
    expect(backoff.waiting(1)).toBe(false);
  });
});
