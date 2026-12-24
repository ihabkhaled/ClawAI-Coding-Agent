import { describe, expect, it } from 'vitest';

import {
  DEFAULT_TOOL_LIMITS,
  resolveToolLimits,
  toolLimitProblem,
} from '../../src/core/tool-limits';
import { TOOL_LIMIT_TABLE } from '../../src/core/tool-limits.constants';
import {
  WORKSPACE_SEARCH_MAX_CANDIDATE_FILES,
  WORKSPACE_SEARCH_MAX_SCANNED_BYTES,
  WORKSPACE_SCAN_TIME_LIMIT_MS,
} from '../../src/infrastructure/workspace-scan.constants';

describe('tool limits', () => {
  it('defaults equal the numbers the tools always used', () => {
    expect(DEFAULT_TOOL_LIMITS.searchTimeoutMs).toBe(WORKSPACE_SCAN_TIME_LIMIT_MS);
    expect(DEFAULT_TOOL_LIMITS.searchMaxFiles).toBe(WORKSPACE_SEARCH_MAX_CANDIDATE_FILES);
    expect(DEFAULT_TOOL_LIMITS.searchMaxBytes).toBe(WORKSPACE_SEARCH_MAX_SCANNED_BYTES);
    expect(DEFAULT_TOOL_LIMITS).toMatchObject({
      searchMaxMatches: 100,
      searchMaxFileBytes: 1_048_576,
      readMaxBytes: 5_242_880,
      listMaxEntries: 400,
      globMaxResults: 500,
      commandTimeoutMs: 120_000,
      commandMaxTimeoutMs: 1_800_000,
      commandOutputChars: 24_000,
    });
  });

  it('returns a frozen object', () => {
    expect(Object.isFrozen(resolveToolLimits({}))).toBe(true);
  });

  it.each(TOOL_LIMIT_TABLE.map((entry) => [entry.key, entry] as const))('%s', (key, entry) => {
    const get = (value: unknown) => resolveToolLimits({ [key]: value })[key];
    // The default is inside its own range.
    expect(entry.default).toBeGreaterThanOrEqual(entry.min);
    expect(entry.default).toBeLessThanOrEqual(entry.max);
    expect(get(entry.min)).toBe(entry.min);
    expect(get(entry.max)).toBe(entry.max);
    for (const bad of [
      entry.min - 1,
      entry.max + 1,
      Number.NaN,
      entry.min + 0.5,
      '50',
      null,
      -5,
      undefined,
      Infinity,
      {},
    ]) {
      expect(get(bad)).toBe(entry.default);
      if (typeof bad !== 'undefined')
        expect(toolLimitProblem(key, bad)).toEqual(expect.any(String));
    }
    expect(toolLimitProblem(key, entry.max)).toBeUndefined();
  });

  it('survives a record that is not an object', () => {
    for (const raw of [null, undefined, 5, 'x', []])
      expect(resolveToolLimits(raw)).toEqual(DEFAULT_TOOL_LIMITS);
  });

  it('lowers the default command time to the maximum when it is higher', () => {
    const limits = resolveToolLimits({ commandTimeoutSeconds: 600, commandMaxTimeoutSeconds: 300 });
    expect(limits.commandTimeoutSeconds).toBe(300);
    expect(limits.commandTimeoutMs).toBe(300_000);
  });

  it('derives milliseconds and bytes', () => {
    const limits = resolveToolLimits({ searchTimeoutSeconds: 7, searchMaxMegabytes: 2 });
    expect(limits.searchTimeoutMs).toBe(7_000);
    expect(limits.searchMaxBytes).toBe(2_097_152);
  });

  it('explains a bad value in plain English', () => {
    expect(toolLimitProblem('searchTimeoutSeconds', 3)).toBe(
      'searchTimeoutSeconds must be between 5 and 120 seconds.',
    );
    expect(toolLimitProblem('searchTimeoutSeconds', 'x')).toContain('whole number');
  });
});
