import { describe, expect, it } from 'vitest';

import { collectContext } from '../../src/core/context-collector';
import { DEFAULT_CONTEXT_EXCLUDES } from '../../src/core/context-defaults.constants';
import { shownPathTest } from '../../src/core/editor-readers-exclusion';
import { excludeGlob } from '../../src/core/exclude-glob';

/** [pattern, path, whether it matches]: every exclude list in the extension reads them the same way. */
const TABLE: readonly (readonly [string, string, boolean])[] = [
  ['**/node_modules/**', 'node_modules/a/index.js', true],
  ['**/node_modules/**', 'packages/a/node_modules/b/c.js', true],
  ['**/node_modules/**', 'src/node_modules.ts', false],
  ['**/.env*', '.env', true],
  ['**/.env*', 'apps/web/.env.local', true],
  ['**/.env*', 'src/environment.ts', false],
  ['**/*secret*', 'src/core/staged-secret-scan.ts', true],
  ['**/*secret*', 'src/core/redaction.ts', false],
  ['dist/**', 'dist/main.js', true],
  ['dist/**', 'src/dist/main.js', false],
  ['*.log', 'debug.log', true],
  ['*.log', 'logs/debug.log', false],
  ['**/*.log', 'logs/debug.log', true],
  ['src/?.ts', 'src/a.ts', true],
  ['src/?.ts', 'src/ab.ts', false],
  ['src/[a-c].ts', 'src/b.ts', true],
  ['src/[a-c].ts', 'src/d.ts', false],
  ['**/*.{png,jpg}', 'media/logo.png', true],
  ['**/*.{png,jpg}', 'media/logo.svg', false],
  ['Private/**', 'private/notes.md', true],
  ['**/Secrets.TXT', 'config/secrets.txt', true],
  ['./docs/**', 'docs/a.md', true],
  ['', 'anything', false],
];

describe('excludeGlob', () => {
  it.each(TABLE)('%s against %s is %s', (pattern, path, expected) => {
    expect(excludeGlob(pattern).test(path)).toBe(expected);
  });

  it('reads a Windows path as the same path', () => {
    expect(excludeGlob('src/core/**').test('src\\core\\a.ts')).toBe(true);
  });

  it('bars everything when a rule is too complex to check, never nothing', () => {
    const wild = Array.from({ length: 200 }, () => '*a').join('');
    expect(excludeGlob(wild).test('anything/at/all')).toBe(true);
    expect(excludeGlob(`${'x'.repeat(5_000)}*`).test('anything')).toBe(true);
  });

  it('answers a pattern built to backtrack in linear time', () => {
    const started = Date.now();
    const matcher = excludeGlob('**/*a*a*a*a*a*a*a*a*a*a*b');
    expect(matcher.test(`${'a/'.repeat(50)}${'a'.repeat(1_500)}`)).toBe(false);
    expect(Date.now() - started).toBeLessThan(1_000);
  });
});

describe('every exclude list reads a line the same way', () => {
  const patterns = [...DEFAULT_CONTEXT_EXCLUDES, '**/*.{png,jpg}', 'private/[a-c]*/**'];
  const paths = [
    'src/core/staged-secret-scan.ts',
    'src/core/redaction.ts',
    'media/Logo.PNG',
    'private/b-team/plan.md',
    'private/d-team/plan.md',
    'node_modules/x/index.js',
    'apps/web/.env.local',
  ];

  it('context collection and the readers agree on each path', () => {
    const shown = shownPathTest(patterns);
    for (const path of paths) {
      const collected = collectContext([{ path, content: 'x' }], {
        exclude: patterns,
        maxFiles: 5,
        maxBytes: 1_000,
      });
      const keptByContext = collected.receipt.included.length === 1;
      // The readers also refuse credential-shaped names; compare on names that are not.
      if (/secret|\.env/u.test(path)) continue;
      expect(shown(path), path).toBe(keptByContext);
    }
  });
});
