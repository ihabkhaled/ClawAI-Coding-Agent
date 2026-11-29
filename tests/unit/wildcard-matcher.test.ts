import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { globMatches } from '../../src/core/glob-match';
import { withinSearchTimeLimit } from '../../src/core/time-limited';
import { compileGlob as compileFileGlob } from '../../src/sdk/file-tools-args';
import { searchFiles } from '../../src/sdk/file-tools-search';
import { compileGlob as compileScopeGlob, normalizeGlob } from '../../src/sdk/write-scope';

/** The old translations to regular expressions: they say what each dialect means. */
const escape = (text: string): string => text.replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`);

const policyOracle = (pattern: string): RegExp =>
  new RegExp(
    `^${pattern
      .split('*')
      .map(escape)
      .join(String.raw`[\s\S]*`)}$`,
    'iu',
  );

function scopeOracle(pattern: string, insensitive: boolean): RegExp {
  const glob = normalizeGlob(pattern);
  let source = '';
  for (let index = 0; index < glob.length; index += 1) {
    const char = glob.charAt(index);
    if (char === '?') source += '[^/]';
    else if (char !== '*') source += escape(char);
    else if (glob.charAt(index + 1) !== '*') source += '[^/]*';
    else if (glob.charAt(index + 2) === '/') {
      source += '(?:[^/]+/)*';
      index += 2;
    } else {
      source += '.*';
      index += 1;
    }
  }
  return new RegExp(`^${source}$`, insensitive ? 'iu' : 'u');
}

/** One character outside a `**`, given how many braces are open. */
function fileToken(char: string, braces: number): string {
  const wildcard = { '*': '[^/]*', '?': '[^/]', '{': '(?:' }[char];
  if (wildcard !== undefined) return wildcard;
  if (braces > 0 && char === '}') return ')';
  return braces > 0 && char === ',' ? '|' : escape(char);
}

const braceChange = (char: string, braces: number): number => {
  if (char === '{') return 1;
  return char === '}' && braces > 0 ? -1 : 0;
};

function fileOracle(pattern: string): RegExp {
  let out = '';
  let braces = 0;
  for (let index = 0; index < pattern.length; index += 1) {
    const char = pattern.charAt(index);
    if (char === '*' && pattern.charAt(index + 1) === '*') {
      const slash = pattern.charAt(index + 2) === '/';
      out += slash ? '(?:.*/)?' : '.*';
      index += slash ? 2 : 1;
      continue;
    }
    out += fileToken(char, braces);
    braces += braceChange(char, braces);
  }
  const prefix = pattern.includes('/') ? '' : '(?:.*/)?';
  return new RegExp(`^${prefix}${out}${')'.repeat(braces)}$`, 'u');
}

/** A small repeatable generator, so a failure can be run again. */
function randomTexts(seed: number): (alphabet: string, longest: number) => string {
  let state = seed;
  const next = (limit: number): number => {
    state = (state * 48_271) % 2_147_483_647;
    return state % limit;
  };
  return (alphabet, longest) => {
    const characters = Array.from(alphabet);
    return Array.from(
      { length: next(longest + 1) },
      () => characters[next(characters.length)],
    ).join('');
  };
}

const VALUES = 'abAB/.\n s';

describe('wildcards mean what they meant before', () => {
  const disagreements = (
    cases: number,
    patterns: string,
    compare: (pattern: string, value: string) => [boolean, boolean] | undefined,
  ): string[] => {
    const text = randomTexts(20_261_129);
    const found: string[] = [];
    let matched = 0;
    for (let index = 0; index < cases; index += 1) {
      const pattern = text(patterns, 7);
      const value = text(VALUES, 8);
      const both = compare(pattern, value);
      if (both === undefined) continue;
      matched += both[0] ? 1 : 0;
      if (both[0] !== both[1]) found.push(JSON.stringify({ pattern, value, expected: both[0] }));
    }
    // A run in which nothing ever matched would prove nothing.
    expect(matched).toBeGreaterThan(cases / 100);
    return found.slice(0, 5);
  };

  it('in policy rules', () => {
    expect(
      disagreements(40_000, 'ab*A./?s', (pattern, value) => [
        policyOracle(pattern).test(value),
        globMatches(pattern, value),
      ]),
    ).toEqual([]);
  });

  it.each([true, false])('in write scopes (case ignored: %s)', (insensitive) => {
    expect(
      disagreements(40_000, 'ab*A./?*', (pattern, value) => [
        scopeOracle(pattern, insensitive).test(value),
        compileScopeGlob(pattern, insensitive).test(value),
      ]),
    ).toEqual([]);
  });

  it('in the file tool', () => {
    expect(
      disagreements(60_000, 'ab*/.?{},*', (pattern, value) => {
        const wildcards = pattern.match(/[*?{]/gu)?.length ?? 0;
        if (pattern.length === 0 || wildcards > 8) return undefined;
        return [
          fileOracle(pattern).test(value),
          compileFileGlob('glob', 'pattern', pattern).test(value),
        ];
      }),
    ).toEqual([]);
  });

  it.each([
    ['src/**/*.ts', 'src/a/b/c.ts', true],
    ['src/**/*.ts', 'src/c.ts', true],
    ['*.{ts,tsx}', 'deep/er/file.tsx', true],
    ['*.{ts,tsx}', 'file.js', false],
    ['src/{a,{b,c}}/x', 'src/c/x', true],
  ])('%s against %s is %s', (pattern, value, expected) => {
    expect(compileFileGlob('glob', 'pattern', pattern).test(value)).toBe(expected);
  });
});

describe('no pattern can make matching run away', () => {
  const quick = (run: () => unknown): number => {
    const started = performance.now();
    run();
    return performance.now() - started;
  };

  it.each([
    ['a policy rule with many stars', () => globMatches(`${'*a'.repeat(20)}*b`, 'a'.repeat(3_000))],
    [
      'a write scope with many double stars',
      () => compileScopeGlob(`${'**a'.repeat(20)}**b`, true).test('a'.repeat(3_000)),
    ],
    [
      'a file pattern at the wildcard limit',
      () => compileFileGlob('glob', 'pattern', `${'*a'.repeat(7)}*b`).test('a'.repeat(3_000)),
    ],
  ])('%s', (_label, run) => {
    expect(quick(run)).toBeLessThan(1_500);
  });

  it('stops a search pattern that runs too long', () => {
    expect(
      quick(() => {
        expect(() =>
          withinSearchTimeLimit(() => /a*a*a*a*a*b/u.test('a'.repeat(5_000)), 300),
        ).toThrow(/took too long/u);
      }),
    ).toBeLessThan(3_000);
    expect(withinSearchTimeLimit(() => 'still works')).toBe('still works');
  });

  it('passes on any other error unchanged', () => {
    const failure = new Error('disk');

    expect(() =>
      withinSearchTimeLimit(() => {
        throw failure;
      }),
    ).toThrow(failure);
  });

  it('refuses such a search in the file tool instead of hanging', async () => {
    const workspace = mkdtempSync(path.join(tmpdir(), 'claw-slow-search-'));
    try {
      writeFileSync(path.join(workspace, 'a.txt'), `${'a'.repeat(3_900)}\n`);
      await expect(searchFiles({ regex: 'a*a*a*a*a*b' }, workspace, workspace)).rejects.toThrow(
        /took too long/u,
      );
    } finally {
      rmSync(workspace, { recursive: true, force: true });
    }
  }, 30_000);
});
