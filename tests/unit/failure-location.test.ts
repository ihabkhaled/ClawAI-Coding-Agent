import { describe, expect, it } from 'vitest';

import { findFailureLocations } from '../../src/core/failure-location';
import { MAX_FAILURE_LOCATIONS } from '../../src/core/failure-location.constants';

describe('findFailureLocations', () => {
  it('prefers the test file with a line over source files and bare names', () => {
    const output = [
      ' FAIL  tests/unit/sum.test.ts > adds numbers',
      'AssertionError: expected 2 to be 3',
      ' at sum (src/sum.ts:4:10)',
      ' > tests/unit/sum.test.ts:12:5',
    ].join('\n');

    expect(findFailureLocations(output).slice(0, 2)).toEqual([
      { path: 'tests/unit/sum.test.ts', line: 12 },
      { path: 'src/sum.ts', line: 4 },
    ]);
  });

  it.each([
    ['tests/test_a.py::test_x FAILED', { path: 'tests/test_a.py' }],
    ['tests/test_a.py:12: AssertionError', { path: 'tests/test_a.py', line: 12 }],
    [
      String.raw`at x (D:\repo\src\a.test.ts:3:4)`,
      { path: String.raw`D:\repo\src\a.test.ts`, line: 3 },
    ],
  ])('reads %s', (output, expected) => {
    expect(findFailureLocations(output)[0]).toEqual(expected);
  });

  it('ignores addresses, dependencies and oversized words', () => {
    const output = `https://evil.example/a.ts:1 node_modules/x/a.ts:1 ${'a'.repeat(600)}.ts:1`;
    expect(findFailureLocations(output)).toEqual([]);
  });

  it('returns a bounded list from a flood of names', () => {
    const output = Array.from({ length: 5_000 }, (_, index) => `src/f${String(index)}.ts:1`);
    expect(findFailureLocations(output.join(' '))).toHaveLength(MAX_FAILURE_LOCATIONS);
  });
});
