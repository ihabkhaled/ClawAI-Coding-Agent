import { describe, expect, it } from 'vitest';

import { changedPathsFromDiff } from '../../src/core/code-review';
import { reviewableDiff } from '../../src/core/review-diff';

function section(path: string, body: string, from = path): string {
  return `diff --git a/${from} b/${path}\n--- a/${from}\n+++ b/${path}\n@@ -1 +1 @@\n-a\n+${body}\n`;
}

describe('reviewableDiff', () => {
  it('keeps ordinary files exactly as Git printed them', () => {
    const diff = section('src/a.ts', 'one') + section('src/b.ts', 'two');
    expect(reviewableDiff(diff, '')).toEqual({ diff, withheldFiles: 0 });
  });

  it('names a file Git does not track yet, so new work is reviewed too', () => {
    const status =
      '# branch.head main\n1 .M N... 100644 100644 100644 a b src/a.ts\n? src/new.ts\n';
    const result = reviewableDiff(section('src/a.ts', 'one'), status);
    expect(changedPathsFromDiff(result.diff)).toEqual(['src/a.ts', 'src/new.ts']);
    expect(result.withheldFiles).toBe(0);
  });

  it('drops a credential-shaped file with its content, tracked or not', () => {
    const diff = section('.env', 'VALUE=hidden') + section('src/a.ts', 'one');
    const result = reviewableDiff(diff, '? .env.local\n');
    expect(result.diff).not.toContain('hidden');
    expect(changedPathsFromDiff(result.diff)).toEqual(['src/a.ts']);
    expect(result.withheldFiles).toBe(2);
  });

  it('does not let a rename carry a credential file through', () => {
    const result = reviewableDiff(section('src/plain.txt', 'hidden', '.env'), '');
    expect(result).toEqual({ diff: '', withheldFiles: 1 });
  });

  it('is not split by a diff header written inside a file', () => {
    const diff = section('src/a.ts', 'diff --git a/.env b/.env');
    expect(reviewableDiff(diff, '')).toEqual({ diff, withheldFiles: 0 });
  });

  it('counts names it cannot read instead of ignoring them', () => {
    const quoted = 'diff --git "a/caf\\303\\251.ts" "b/caf\\303\\251.ts"\n+x\n';
    expect(reviewableDiff(quoted, '? "tab\\tname.ts"\n')).toEqual({ diff: '', withheldFiles: 2 });
  });

  it('has nothing to say about a clean tree', () => {
    expect(reviewableDiff('', '# branch.head main\n')).toEqual({ diff: '', withheldFiles: 0 });
  });
});
