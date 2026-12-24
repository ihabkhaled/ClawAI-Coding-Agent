import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { parseHeadlessArgs } from '../../src/headless/headless-args';
import { HEADLESS_USAGE } from '../../src/headless/headless-args.constants';

const cwd = path.resolve('/work');

function parse(...extra: string[]) {
  return parseHeadlessArgs(['-p', 'task', ...extra], {}, cwd);
}

function limitsOf(...extra: string[]) {
  const parsed = parse(...extra);
  if (parsed.kind !== 'run') throw new Error(`expected a run, got ${parsed.kind}`);
  return parsed.invocation.toolLimits;
}

function problem(...extra: string[]): string {
  const parsed = parse(...extra);
  if (parsed.kind !== 'usage') throw new Error(`expected usage, got ${parsed.kind}`);
  return parsed.message;
}

describe('--limit', () => {
  it('is absent without the option, so the SDK keeps its own numbers', () => {
    expect(limitsOf()).toBeUndefined();
  });

  it('sets one limit and leaves the others at the table defaults', () => {
    const limits = limitsOf('--limit', 'searchMaxMatches=250');
    expect(limits?.searchMaxMatches).toBe(250);
    expect(limits?.readMaxMegabytes).toBe(5);
    expect(limits?.commandTimeoutSeconds).toBe(120);
  });

  it('keeps the command line search walk at 8 seconds, not the editor 20', () => {
    expect(limitsOf('--limit', 'listMaxEntries=100')?.searchTimeoutMs).toBe(8_000);
    expect(limitsOf('--limit', 'searchTimeoutSeconds=30')?.searchTimeoutMs).toBe(30_000);
  });

  it('is repeatable', () => {
    const limits = limitsOf('--limit', 'listMaxEntries=100', '--limit', 'globMaxResults=900');
    expect(limits?.listMaxEntries).toBe(100);
    expect(limits?.globMaxResults).toBe(900);
  });

  it('the last value for a key wins', () => {
    const limits = limitsOf('--limit', 'searchMaxMatches=20', '--limit', 'searchMaxMatches=30');
    expect(limits?.searchMaxMatches).toBe(30);
  });

  it('accepts the edges of the range', () => {
    expect(limitsOf('--limit', 'searchMaxMatches=10')?.searchMaxMatches).toBe(10);
    expect(limitsOf('--limit', 'searchMaxMatches=1000')?.searchMaxMatches).toBe(1_000);
  });

  it('refuses an unknown key and lists the real ones', () => {
    const message = problem('--limit', 'bogus=5');
    expect(message).toContain('"bogus" is not a limit');
    expect(message).toContain('searchMaxMatches');
  });

  it('refuses the two editor-only keys', () => {
    expect(problem('--limit', 'searchMaxFiles=500')).toContain('editor setting');
    expect(problem('--limit', 'searchMaxMegabytes=8')).toContain('editor setting');
  });

  it('refuses a value that is not a number', () => {
    expect(problem('--limit', 'searchMaxMatches=lots')).toContain('whole number');
  });

  it('refuses a fraction', () => {
    expect(problem('--limit', 'searchMaxMatches=12.5')).toContain('whole number');
  });

  it('refuses a value below the minimum, naming the range', () => {
    expect(problem('--limit', 'searchMaxMatches=9')).toContain('between 10 and 1000');
  });

  it('refuses a value above the maximum, naming the range', () => {
    expect(problem('--limit', 'readMaxMegabytes=51')).toContain('between 1 and 50');
  });

  it('refuses an empty value, a missing equals sign and an empty key', () => {
    expect(problem('--limit', 'searchMaxMatches=')).toContain('key=number');
    expect(problem('--limit', 'searchMaxMatches')).toContain('key=number');
    expect(problem('--limit', '=5')).toContain('not a limit');
  });

  it('refuses --limit with no value', () => {
    expect(problem('--limit')).toBe('--limit needs a value.');
    expect(problem('--limit', '--json')).toBe('--limit needs a value.');
  });

  it('is documented in the help text', () => {
    expect(HEADLESS_USAGE).toContain('--limit <key>=<number>');
  });

  it('lowers the default command timeout when the ceiling is set below it', () => {
    expect(limitsOf('--limit', 'commandMaxTimeoutSeconds=60')?.commandTimeoutSeconds).toBe(60);
  });
});
