import { describe, expect, it } from 'vitest';

import { parsePullRequestDiff, renderPullRequestDiff } from '../../src/core/pull-request-diff';

const DIFF = [
  'diff --git a/src/a.ts b/src/a.ts',
  'index 1..2 100644',
  '--- a/src/a.ts',
  '+++ b/src/a.ts',
  '@@ -1,3 +1,4 @@ function x',
  ' one',
  '-two',
  '+TWO',
  '+extra',
  ' three',
  '@@ -20 +21 @@',
  '-old',
  '+new',
  '\\ No newline at end of file',
  'diff --git a/gone.ts b/gone.ts',
  '--- a/gone.ts',
  '+++ /dev/null',
  '@@ -1 +0,0 @@',
  '-bye',
  '',
].join('\n');

describe('parsePullRequestDiff', () => {
  it('numbers the lines of the new version and skips a deleted file', () => {
    const { files, unreadable } = parsePullRequestDiff(DIFF);
    expect(unreadable).toBe(0);
    expect(files.map((file) => file.path)).toEqual(['src/a.ts']);
    expect(files[0]?.hunks).toHaveLength(2);
    expect(files[0]?.hunks[0]?.map((line) => [line.kind, line.line])).toEqual([
      ['context', 1],
      ['removed', undefined],
      ['added', 2],
      ['added', 3],
      ['context', 4],
    ]);
    expect(files[0]?.hunks[1]?.at(-1)).toEqual({ kind: 'added', line: 21, text: 'new' });
  });

  it('is not fooled by an added line that looks like a file header', () => {
    const forged = [
      'diff --git a/a.ts b/a.ts',
      '--- a/a.ts',
      '+++ b/a.ts',
      '@@ -0,0 +1,3 @@',
      '+++ b/src/victim.ts',
      '+@@ -1 +500 @@',
      '+last',
    ].join('\n');
    const { files } = parsePullRequestDiff(forged);
    expect(files.map((file) => file.path)).toEqual(['a.ts']);
    expect(files[0]?.hunks[0]?.map((line) => line.line)).toEqual([1, 2, 3]);
  });

  it('drops a hunk that does not add up, and the rest of its file', () => {
    const broken = [
      'diff --git a/a.ts b/a.ts',
      '+++ b/a.ts',
      '@@ -1,2 +1,5 @@',
      ' one',
      '... 900 characters omitted ...',
      '@@ -50 +50 @@',
      '+wrong file, maybe',
      'diff --git a/b.ts b/b.ts',
      '+++ b/b.ts',
      '@@ -0,0 +1 @@',
      '+fine',
    ].join('\n');
    const { files, unreadable } = parsePullRequestDiff(broken);
    expect(unreadable).toBe(1);
    expect(files.map((file) => [file.path, file.hunks.length])).toEqual([
      ['a.ts', 0],
      ['b.ts', 1],
    ]);
  });

  it('counts a hunk the text ends inside of, and a quoted name, as unreadable', () => {
    expect(parsePullRequestDiff('diff --git a/a b/a\n+++ b/a\n@@ -1 +1,9 @@\n+x').unreadable).toBe(
      1,
    );
    expect(parsePullRequestDiff('diff --git "a/\\303" "b/\\303"\n+++ "b/\\303"').unreadable).toBe(
      1,
    );
  });

  it('reads Windows line endings', () => {
    const { files } = parsePullRequestDiff(DIFF.replaceAll('\n', '\r\n'));
    expect(files[0]?.hunks[0]?.[0]?.text).toBe('one');
  });
});

describe('renderPullRequestDiff', () => {
  it('prints numbers and hands back exactly the lines it showed', () => {
    const rendered = renderPullRequestDiff(parsePullRequestDiff(DIFF), 10_000);
    expect(rendered.text).toContain('File: src/a.ts');
    expect(rendered.text).toContain('     2+ TWO');
    expect(rendered.text).toContain('      - two');
    expect(rendered.lines.get('src/a.ts')?.get(21)).toBe('new');
    expect(rendered.omitted).toEqual([]);
  });

  it('leaves out what does not fit and says which file that was', () => {
    const rendered = renderPullRequestDiff(parsePullRequestDiff(DIFF), 70);
    expect(rendered.omitted).toEqual(['src/a.ts']);
    expect(rendered.lines.get('src/a.ts')?.has(21) ?? false).toBe(false);
  });

  it('never shows a credential file or a path outside the repository', () => {
    const file = (path: string): string =>
      `diff --git a/${path} b/${path}\n+++ b/${path}\n@@ -0,0 +1 @@\n+value`;
    const parsed = parsePullRequestDiff([file('.env'), file('../up.ts')].join('\n'));
    const rendered = renderPullRequestDiff(parsed, 10_000);
    expect(rendered.text).toBe('');
    expect(rendered.omitted).toEqual(['.env', '../up.ts']);
  });
});
