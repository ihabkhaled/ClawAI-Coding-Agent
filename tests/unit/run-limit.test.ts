import { describe, expect, it } from 'vitest';

import { effectiveRunLimit } from '../../src/core/runtime/run-limit';

describe('effectiveRunLimit', () => {
  it.each([
    [5, 3, 3],
    [5, undefined, 5],
    [2, 8, 2],
    [0, undefined, 1],
    [-4, undefined, 1],
    [99, undefined, 8],
    [99, 256, 8],
    [Number.NaN, undefined, 2],
    [2.5, undefined, 2],
    ['4', undefined, 2],
    [undefined, undefined, 2],
    [4, 0, 4],
    [4, Number.NaN, 4],
    [4, 1, 1],
  ])('setting %s with server limit %s gives %s', (setting, negotiated, expected) => {
    expect(effectiveRunLimit(setting, negotiated)).toBe(expected);
  });
});
