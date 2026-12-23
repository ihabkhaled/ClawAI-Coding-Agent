import { describe, expect, it } from 'vitest';

import { applyConflictResolutions, parseConflictMarkers } from '../../src/core/merge-conflict';

import type { ConflictHunk, ConflictProposal } from '../../src/core/merge-conflict.types';

const plainConflict = [
  'line before',
  '<<<<<<< HEAD',
  'our line',
  '=======',
  'their line',
  '>>>>>>> feature',
  'line after',
].join('\n');

const diff3Conflict = [
  '<<<<<<< HEAD',
  'our line',
  '||||||| merged common ancestors',
  'base line',
  '=======',
  'their line',
  '>>>>>>> feature',
].join('\n');

describe('parseConflictMarkers', () => {
  it('parses one plain two-way hunk with its labels and surrounding text intact', () => {
    const result = parseConflictMarkers('src/a.ts', plainConflict);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.file.hunks).toHaveLength(1);
    const [hunk] = result.file.hunks;
    expect(hunk).toMatchObject({
      filePath: 'src/a.ts',
      startLine: 2,
      endLine: 6,
      oursLabel: 'HEAD',
      theirsLabel: 'feature',
      ours: 'our line',
      theirs: 'their line',
    });
    expect(hunk?.base).toBeUndefined();
  });

  it('parses a diff3 hunk, capturing the base section', () => {
    const result = parseConflictMarkers('src/b.ts', diff3Conflict);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.file.hunks).toHaveLength(1);
    expect(result.file.hunks[0]).toMatchObject({
      ours: 'our line',
      base: 'base line',
      theirs: 'their line',
    });
  });

  it('parses multiple independent hunks in one file', () => {
    const content = [plainConflict, 'between', plainConflict.replace('feature', 'other')].join(
      '\n',
    );
    const result = parseConflictMarkers('src/c.ts', content);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.file.hunks).toHaveLength(2);
    expect(result.file.hunks[0]?.id).not.toEqual(result.file.hunks[1]?.id);
  });

  it('refuses a file with no conflict markers', () => {
    const result = parseConflictMarkers('src/d.ts', 'nothing to see here');
    expect(result).toEqual({ ok: false, filePath: 'src/d.ts', reason: 'no-conflicts' });
  });

  it('refuses binary content', () => {
    const result = parseConflictMarkers(
      'image.bin',
      '<<<<<<< HEAD\n\u0000binary\n=======\n>>>>>>> x',
    );
    expect(result).toMatchObject({ ok: false, reason: 'binary' });
  });

  it('refuses an oversized file', () => {
    const huge = `<<<<<<< HEAD\n${'x'.repeat(2_000_001)}\n=======\ny\n>>>>>>> feature`;
    const result = parseConflictMarkers('src/e.ts', huge);
    expect(result).toMatchObject({ ok: false, reason: 'too-large' });
  });

  it('refuses an unterminated conflict marker', () => {
    const result = parseConflictMarkers('src/f.ts', '<<<<<<< HEAD\nour line\n=======\ntheir line');
    expect(result).toEqual({
      ok: false,
      filePath: 'src/f.ts',
      reason: 'unterminated-marker',
      line: 1,
    });
  });

  it('refuses a nested conflict marker', () => {
    const nested = [
      '<<<<<<< HEAD',
      'our line',
      '<<<<<<< nested',
      '=======',
      'their line',
      '>>>>>>> feature',
    ].join('\n');
    const result = parseConflictMarkers('src/g.ts', nested);
    expect(result).toEqual({ ok: false, filePath: 'src/g.ts', reason: 'nested-marker', line: 3 });
  });

  it('refuses a second separator or an end marker before the separator', () => {
    const twoSeparators = '<<<<<<< HEAD\na\n=======\nb\n=======\nc\n>>>>>>> feature';
    const noSeparator = '<<<<<<< HEAD\na\n>>>>>>> feature';
    expect(parseConflictMarkers('a.md', twoSeparators)).toMatchObject({ reason: 'nested-marker' });
    expect(parseConflictMarkers('a.md', noSeparator)).toMatchObject({ reason: 'nested-marker' });
  });

  it('reads a longer run of marker characters as content', () => {
    const content = [
      'Title',
      '==========',
      '<<<<<<< HEAD',
      'Ours',
      '========',
      '=======',
      'Theirs',
      '>>>>>>> feature',
    ].join('\n');
    const result = parseConflictMarkers('a.md', content);
    expect(result.ok && result.file.hunks[0]).toMatchObject({
      ours: 'Ours\n========',
      theirs: 'Theirs',
    });
  });

  it('refuses an orphan marker with no opening <<<<<<< of its own', () => {
    const result = parseConflictMarkers('src/h.ts', 'before\n=======\nafter');
    expect(result).toEqual({ ok: false, filePath: 'src/h.ts', reason: 'orphan-marker', line: 2 });
  });
});

describe('applyConflictResolutions', () => {
  function hunk(overrides: Partial<ConflictHunk> = {}): ConflictHunk {
    return {
      id: 'src/a.ts#2',
      filePath: 'src/a.ts',
      startLine: 2,
      endLine: 6,
      oursLabel: 'HEAD',
      theirsLabel: 'feature',
      ours: 'our line',
      theirs: 'their line',
      ...overrides,
    };
  }

  function proposal(overrides: Partial<ConflictProposal> = {}): ConflictProposal {
    return {
      hunkId: 'src/a.ts#2',
      resolvedText: 'resolved line',
      reason: 'took theirs',
      confidence: 'high',
      ...overrides,
    };
  }

  it('replaces the hunk lines with the resolved text', () => {
    const resolved = applyConflictResolutions(
      plainConflict,
      [hunk()],
      new Map([['src/a.ts#2', proposal()]]),
    );
    expect(resolved).toBe(['line before', 'resolved line', 'line after'].join('\n'));
  });

  it('keeps Windows line endings in a file that uses them', () => {
    const resolved = applyConflictResolutions(
      plainConflict.replaceAll('\n', '\r\n'),
      [hunk()],
      new Map([['src/a.ts#2', proposal({ resolvedText: 'one\ntwo' })]]),
    );
    expect(resolved).toBe('line before\r\none\r\ntwo\r\nline after');
  });

  it('removes the whole conflict when the resolution is empty', () => {
    const resolved = applyConflictResolutions(
      plainConflict,
      [hunk()],
      new Map([['src/a.ts#2', proposal({ resolvedText: '' })]]),
    );
    expect(resolved).toBe('line before\nline after');
  });

  it('leaves a hunk untouched when it has no proposal', () => {
    const resolved = applyConflictResolutions(plainConflict, [hunk()], new Map());
    expect(resolved).toBe(plainConflict);
  });

  it('applies resolutions for multiple hunks without their line numbers colliding', () => {
    const second = hunk({
      id: 'src/a.ts#10',
      startLine: 10,
      endLine: 14,
      theirsLabel: 'other',
    });
    const content = [plainConflict, 'between', plainConflict.replace('feature', 'other')].join(
      '\n',
    );
    const resolved = applyConflictResolutions(
      content,
      [hunk(), second],
      new Map([
        ['src/a.ts#2', proposal({ resolvedText: 'first resolved' })],
        ['src/a.ts#10', proposal({ hunkId: 'src/a.ts#10', resolvedText: 'second resolved' })],
      ]),
    );
    expect(resolved).toBe(
      [
        'line before',
        'first resolved',
        'line after',
        'between',
        'line before',
        'second resolved',
        'line after',
      ].join('\n'),
    );
  });
});
