import { describe, expect, it } from 'vitest';

import { changeCategory, changedLineCount, orderChanges } from '../../src/core/change-order';

describe('changeCategory', () => {
  it.each([
    ['src/app.ts', 'source'],
    ['src/latest.java', 'source'],
    ['src/contest/run.py', 'source'],
    ['src/app.test.ts', 'test'],
    ['tests/helpers/make.ts', 'test'],
    ['src/UserServiceTest.java', 'test'],
    ['pkg/test_user.py', 'test'],
    ['package.json', 'config'],
    ['.github/workflows/ci.yml', 'config'],
    ['vite.config.ts', 'config'],
    ['Dockerfile', 'config'],
    ['requirements.txt', 'config'],
    ['docs/guide.md', 'docs'],
    ['LICENSE', 'docs'],
    ['dist/app.js', 'generated'],
    ['src\\generated\\api.ts', 'generated'],
    ['tests/__snapshots__/a.snap', 'generated'],
    ['package-lock.json', 'lock'],
    ['apps/web/YARN.LOCK', 'lock'],
  ])('%s is %s', (path, category) => {
    expect(changeCategory(path)).toBe(category);
  });
});

describe('changedLineCount', () => {
  it('counts added and removed lines and ignores moved ones', () => {
    expect(changedLineCount('a\nb\nc', 'c\na\nd')).toBe(2);
    expect(changedLineCount('', 'a\nb')).toBe(2);
    expect(changedLineCount('a\r\nb', 'a\nb')).toBe(0);
  });
});

describe('orderChanges', () => {
  it('puts source first and lock files last, larger changes first, then by path', () => {
    const paths = [
      ['package-lock.json', 900],
      ['dist/app.js', 500],
      ['README.md', 50],
      ['tsconfig.json', 2],
      ['tests/app.test.ts', 80],
      ['src/b.ts', 3],
      ['src/a.ts', 3],
      ['src/large.ts', 40],
    ] as const;
    const changes = paths.map(([path, weight]) => ({ path, weight }));
    const expected = [
      'src/large.ts',
      'src/a.ts',
      'src/b.ts',
      'tests/app.test.ts',
      'tsconfig.json',
      'README.md',
      'dist/app.js',
      'package-lock.json',
    ];
    expect(orderChanges(changes).map(({ path }) => path)).toEqual(expected);
    expect(orderChanges([...changes].reverse()).map(({ path }) => path)).toEqual(expected);
  });
});
