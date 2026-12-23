import { describe, expect, it } from 'vitest';

import { MAX_LIFECYCLE_HOOKS, readLifecycleHooks } from '../../src/core/lifecycle-hook';

const guard = { event: 'before-tool', command: 'guard', blocking: true };

describe('readLifecycleHooks', () => {
  it('keeps a blocking guard that sits beside a broken entry', () => {
    const result = readLifecycleHooks([{ event: 'typo', command: 'x' }, guard, 'text']);

    expect(result.hooks).toEqual([{ ...guard, arguments: [] }]);
    expect(result.rejected).toBe(2);
  });

  it('reports a value that is no list, and is silent when nothing is set', () => {
    expect(readLifecycleHooks({ hooks: [guard] })).toEqual({ hooks: [], rejected: 1 });
    expect(readLifecycleHooks(undefined)).toEqual({ hooks: [], rejected: 0 });
  });

  it('counts the entries past the limit as left out', () => {
    const many = Array.from({ length: MAX_LIFECYCLE_HOOKS + 3 }, () => guard);

    expect(readLifecycleHooks(many).hooks).toHaveLength(MAX_LIFECYCLE_HOOKS);
    expect(readLifecycleHooks(many).rejected).toBe(3);
  });
});
