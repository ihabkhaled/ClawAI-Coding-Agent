import { describe, expect, it } from 'vitest';

import {
  codeBlockTarget,
  fileOfCode,
  textWithAppendedCode,
  textWithInsertedCode,
} from '../../src/core/code-block-target';

describe('codeBlockTarget', () => {
  it('reads a language alone', () => {
    expect(codeBlockTarget('ts')).toEqual({ language: 'typescript' });
    expect(codeBlockTarget('py')).toEqual({ language: 'python' });
  });

  it('reads a path named in the fence line', () => {
    expect(codeBlockTarget('ts title="src/a.ts"')).toEqual({
      path: 'src/a.ts',
      language: 'typescript',
    });
    expect(codeBlockTarget('ts:src/a.ts')).toMatchObject({ path: 'src/a.ts' });
    expect(codeBlockTarget('src/a.ts')).toMatchObject({ path: 'src/a.ts' });
  });

  it('gives nothing for an empty line', () => {
    expect(codeBlockTarget('')).toEqual({});
  });

  it('leaves out a path that leaves the workspace', () => {
    for (const info of [
      'ts title="../../etc/passwd"',
      'ts file=/etc/hosts',
      'ts path=C:/Windows/x.ts',
    ]) {
      expect(codeBlockTarget(info).path).toBeUndefined();
    }
  });

  it('leaves out a language name that is not a plain id', () => {
    expect(codeBlockTarget('<script>')).toEqual({});
  });
});

describe('code placement', () => {
  it('replaces the selected range with the code in the file line ending', () => {
    expect(textWithInsertedCode('abcdef', { start: 2, end: 4 }, 'X\nY', '\r\n')).toBe('abX\r\nYef');
  });

  it('ends a whole file with one line break', () => {
    expect(fileOfCode('a', '\n')).toBe('a\n');
    expect(fileOfCode('a\n', '\r\n')).toBe('a\r\n');
  });

  it('adds to the end of a file on a new line', () => {
    expect(textWithAppendedCode('one', 'two', '\n')).toBe('one\ntwo\n');
    expect(textWithAppendedCode('one\n', 'two', '\n')).toBe('one\ntwo\n');
    expect(textWithAppendedCode('', 'two', '\n')).toBe('two\n');
  });
});
