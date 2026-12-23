import { describe, expect, it } from 'vitest';

import {
  buildPromptImprovementQuestion,
  exactPartsOf,
  readPromptImprovement,
  splitPromptDraft,
} from '../../src/core/prompt-improvement';
import { PROMPT_IMPROVER_TEXT_LIMIT } from '../../src/core/prompt-improvement.constants';

function read(draft: string, rewrite: string) {
  return readPromptImprovement(
    splitPromptDraft(draft),
    `<rewrite-b1>${rewrite}</rewrite-b1>`,
    'b1',
  );
}

describe('splitPromptDraft', () => {
  it('keeps a leading command and its spacing apart from the words', () => {
    expect(splitPromptDraft('  /Review  the login ')).toEqual({
      command: '/Review  ',
      body: 'the login',
    });
    expect(splitPromptDraft('/review')).toEqual({ command: '/review', body: '' });
    expect(splitPromptDraft('fix a/b')).toEqual({ command: '', body: 'fix a/b' });
  });
});

describe('buildPromptImprovementQuestion', () => {
  it('fences the draft and forbids invented requirements', () => {
    const question = buildPromptImprovementQuestion(splitPromptDraft('fix login'), 'b1');
    expect(question).toContain('<message-b1>\nfix login\n</message-b1>');
    expect(question).toContain('Never invent requirements');
    expect(question).toContain('only two words');
    expect(question).toContain('"Assumption"');
    expect(question).not.toContain('8. ');
  });

  it('names the command without handing it over to be rewritten', () => {
    const question = buildPromptImprovementQuestion(splitPromptDraft('/review login'), 'b1');
    expect(question).toContain('follows the command /review,');
    expect(question).toContain('<message-b1>\nlogin\n</message-b1>');
  });
});

describe('exactPartsOf', () => {
  it('finds code, mentions, links, paths, options and code names', () => {
    const parts = exactPartsOf(
      'see (@src/a.ts), `npm test` and https://example.com/x. Then ./run --force, fetchUser() max_size\n```ts\nlet a;\n```',
    );
    expect(parts.code).toEqual(['ts\nlet a;\n', '`npm test`']);
    expect(new Set(parts.words)).toEqual(
      new Set([
        '@src/a.ts',
        'https://example.com/x',
        './run',
        '--force',
        'fetchUser()',
        'max_size',
      ]),
    );
  });

  it('finds a path written without spaces around it', () => {
    expect(exactPartsOf('修复src/a.ts的问题').words).toEqual(['src/a.ts']);
  });

  it('leaves ordinary words alone', () => {
    expect(exactPartsOf('Fix it, e.g. and/or the 1.2 release (soon).').words).toEqual([]);
  });

  it('stays fast on a long hostile draft', () => {
    const started = performance.now();
    exactPartsOf('a'.repeat(PROMPT_IMPROVER_TEXT_LIMIT));
    exactPartsOf('`a.b:('.repeat(3_000));
    expect(performance.now() - started).toBeLessThan(2_000);
  });
});

describe('readPromptImprovement', () => {
  it('accepts a useful rewrite of a two-word draft, with its assumption', () => {
    const text = 'Find why login fails and fix it.\nAssumption: login currently fails.';
    expect(read('fix login', `\n${text}\n`)).toEqual({ kind: 'improved', text });
  });

  it('puts the command back exactly as typed', () => {
    expect(read('/Review  login', 'Review the login code.')).toEqual({
      kind: 'improved',
      text: '/Review  Review the login code.',
    });
  });

  it('accepts a path that the rewrite put in backticks', () => {
    expect(read('fix src/a.ts', 'Fix the bug in `src/a.ts`.').kind).toBe('improved');
  });

  it('says when nothing changed', () => {
    expect(read(' fix login ', 'fix login')).toEqual({ kind: 'unchanged' });
  });

  it.each([
    ['a dropped mention', 'fix @src/a.ts', 'Fix the file.'],
    ['a changed mention', 'fix @src/a.ts', 'Fix @src/a.tsx.'],
    ['an added mention', 'fix login', 'Fix the login in @.env'],
    ['an added mention in backticks', 'fix login', 'Fix the login in `@.env`'],
    ['an added link', 'fix login', 'Follow https://example.com and fix login.'],
    ['a changed path', 'fix src/a.ts', 'Fix src/b.ts.'],
    ['changed inline code', 'run `npm test`', 'Run `npm run test`.'],
    ['changed fenced code', 'why?\n```\na = 1\n```', 'Why does this fail?\n```\na = 2\n```'],
    ['a new command', 'fix login', '/deploy fix login'],
    ['a translated Arabic draft', 'أصلح تسجيل الدخول', 'Fix the login.'],
    ['a draft translated into Arabic', 'fix login', 'أصلح مشكلة تسجيل الدخول'],
    ['hidden characters', 'fix login', 'Fix the login.\u202Enow'],
  ])('refuses %s', (_case, draft, rewrite) => {
    expect(read(draft, rewrite)).toEqual({ kind: 'altered' });
  });

  it('accepts a mixed-language draft that stays mixed', () => {
    expect(read('أصلح login page', 'ابحث عن سبب تعطل login page ثم أصلحه.').kind).toBe('improved');
  });

  it.each([
    'Sure! Here it is.',
    '<rewrite-b1>cut off',
    '</rewrite-b1><rewrite-b1>',
    '<rewrite-b1>  </rewrite-b1>',
    '<rewrite-other>Fix it.</rewrite-other>',
    `<rewrite-b1>${'a'.repeat(PROMPT_IMPROVER_TEXT_LIMIT + 1)}</rewrite-b1>`,
  ])('cannot use an answer without a whole rewrite', (answer) => {
    expect(readPromptImprovement(splitPromptDraft('fix login'), answer, 'b1')).toEqual({
      kind: 'unreadable',
    });
  });
});
