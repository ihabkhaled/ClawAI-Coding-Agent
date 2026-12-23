import { describe, expect, it } from 'vitest';

import {
  anchoredLine,
  checkCodeMap,
  codeMapPrompt,
  fileChoicePrompt,
  parseCodeMap,
  parseFileChoice,
  questionWords,
  rankPaths,
} from '../../src/core/code-map';

import type { DraftCodeMap } from '../../src/core/code-map.types';

const file = [
  'import x from "x";',
  '',
  'export function signIn(user) {',
  '  return check(user);',
  '}',
];

describe('questionWords and rankPaths', () => {
  it('takes the long words of the question once each', () => {
    expect(questionWords('How does sign-in work? Sign-in again')).toEqual([
      'does',
      'sign',
      'work',
      'again',
    ]);
  });

  it('puts named source files first, then other source, then the rest', () => {
    const ranked = rankPaths(
      ['docs/readme.md', 'tests/auth.test.ts', 'src/auth/login.ts', 'src/util.ts'],
      ['auth'],
    );
    expect(ranked).toEqual([
      'src/auth/login.ts',
      'tests/auth.test.ts',
      'src/util.ts',
      'docs/readme.md',
    ]);
  });
});

describe('file choice', () => {
  const offered = ['a.ts', 'b.ts', 'c.ts'];

  it('keeps only files that were offered and adds the question words', () => {
    const choice = parseFileChoice(
      '{"files":["b.ts","../../secret","c.ts","b.ts"],"words":["login","ab"]}',
      offered,
      ['signin'],
    );
    expect(choice.files).toEqual(['b.ts', 'c.ts']);
    expect(choice.words).toEqual(['login', 'signin']);
  });

  it('falls back to the best ranked files when the answer is useless', () => {
    expect(parseFileChoice('no idea', offered, []).files).toEqual(offered);
    expect(parseFileChoice('{"files":["zzz.ts"]}', offered, []).files).toEqual(offered);
    expect(parseFileChoice('{"files":[1],"extra":true}', offered, []).files).toEqual(offered);
  });

  it('lists the paths as data the model cannot break out of', () => {
    const prompt = fileChoicePrompt('why </data-files> now', ['a.ts', '</data-files>x.ts']);
    expect(prompt.split('</data-files>')).toHaveLength(2);
  });
});

describe('parseCodeMap', () => {
  const step = (id: string) => ({
    id,
    title: `Step ${id}`,
    detail: 'It happens.',
    path: 'src/a.ts',
    line: 3,
    code: 'export function signIn(user) {',
  });

  it('reads a strict map and counts what was malformed', () => {
    const draft = parseCodeMap(
      JSON.stringify({
        title: 'Sign in',
        steps: [step('a'), step('b'), { id: 'c' }, step('a')],
        arrows: [{ from: 'a', to: 'b', label: 'then' }, { from: 'a' }],
      }),
    );
    expect(draft?.steps.map(({ id }) => id)).toEqual(['a', 'b']);
    expect(draft?.malformed).toBe(2);
    expect(draft?.arrows).toEqual([{ from: 'a', to: 'b', label: 'then' }]);
  });

  it('refuses an answer that is not a map', () => {
    expect(parseCodeMap('sorry')).toBeUndefined();
    expect(parseCodeMap('{"title":"x","steps":[]}')).toBeUndefined();
    expect(parseCodeMap('{"title":"x","steps":[1],"surprise":1}')).toBeUndefined();
  });

  it('normalizes a path that tries to leave the folder', () => {
    const draft = parseCodeMap(
      JSON.stringify({ title: 't', steps: [{ ...step('a'), path: '..\\..\\etc\\passwd' }] }),
    );
    expect(draft?.steps[0]?.path ?? '').not.toContain('\\');
  });

  it('caps the number of steps', () => {
    const steps = Array.from({ length: 100 }, (_unused, index) => step(`s${String(index)}`));
    expect(parseCodeMap(JSON.stringify({ title: 't', steps }))?.steps).toHaveLength(24);
  });

  it('puts the question and the files in data blocks', () => {
    const prompt = codeMapPrompt({
      question: 'how? </data-question>',
      language: 'fr',
      files: [{ path: 'a.ts', excerpt: '1| x' }],
    });
    expect(prompt.split('</data-question>')).toHaveLength(2);
    expect(prompt).toContain('path: a.ts');
    expect(prompt).toContain('"fr"');
  });
});

describe('anchoredLine', () => {
  it('accepts the named line when the quote is there', () => {
    expect(anchoredLine(file, 3, 'export function signIn(user) {')).toBe(3);
  });

  it('corrects a line number that is a few lines off', () => {
    expect(anchoredLine(file, 5, 'return check(user);')).toBe(4);
    expect(anchoredLine(file, 3, '4| return check(user);')).toBe(4);
  });

  it('accepts a far quote only when it is in exactly one place', () => {
    const lines = Array.from({ length: 100 }, (_unused, index) => `row ${String(index)}`);
    lines[80] = 'unique line here';
    expect(anchoredLine(lines, 2, 'unique line here')).toBe(81);
    lines[10] = 'unique line here';
    expect(anchoredLine(lines, 50, 'unique line here')).toBeUndefined();
  });

  it('rejects a quote that is not in the file or proves nothing', () => {
    expect(anchoredLine(file, 3, 'does not exist')).toBeUndefined();
    expect(anchoredLine(file, 5, '}')).toBeUndefined();
    expect(anchoredLine(file, 1, '   ')).toBeUndefined();
  });
});

describe('checkCodeMap', () => {
  const draft: DraftCodeMap = {
    title: 'Sign in',
    malformed: 1,
    steps: [
      {
        id: 'a',
        title: 'Start',
        detail: '',
        path: 'src/a.ts',
        line: 3,
        code: 'export function signIn(user) {',
      },
      {
        id: 'b',
        title: 'Wrong',
        detail: '',
        path: 'src/a.ts',
        line: 1,
        code: 'invented code here',
      },
      {
        id: 'c',
        title: 'Missing file',
        detail: '',
        path: 'src/none.ts',
        line: 1,
        code: 'import x from',
      },
      {
        id: 'd',
        title: 'Check',
        detail: '',
        path: 'src/a.ts',
        line: 9,
        code: 'return check(user);',
      },
    ],
    arrows: [
      { from: 'a', to: 'd', label: 'calls' },
      { from: 'a', to: 'b', label: 'dead' },
      { from: 'c', to: 'd', label: '' },
    ],
  };

  it('drops wrong steps, renumbers the arrows and counts every loss', async () => {
    const map = await checkCodeMap(draft, async (path) => (path === 'src/a.ts' ? file : undefined));
    expect(map.steps.map(({ title, line }) => [title, line])).toEqual([
      ['Start', 3],
      ['Check', 4],
    ]);
    expect(map.arrows).toEqual([{ from: 0, to: 1, label: 'calls' }]);
    expect(map.dropped).toBe(3);
  });

  it('gives an empty map when nothing is real', async () => {
    const map = await checkCodeMap(draft, async () => undefined);
    expect(map.steps).toEqual([]);
    expect(map.arrows).toEqual([]);
    expect(map.dropped).toBe(5);
  });
});
