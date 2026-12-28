import { describe, expect, it } from 'vitest';

import { capForegroundTimeout } from '../../src/core/command-timeout';

describe('capForegroundTimeout', () => {
  it('stops a two hour request at ten minutes', () => {
    expect(capForegroundTimeout({ timeoutMs: 7_200_000 }).timeoutMs).toBe(600_000);
  });

  it('keeps a shorter request and the rest of the command', () => {
    expect(capForegroundTimeout({ timeoutMs: 5_000, executable: 'node' })).toEqual({
      timeoutMs: 5_000,
      executable: 'node',
    });
  });
});
