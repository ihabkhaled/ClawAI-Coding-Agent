import { describe, expect, it } from 'vitest';

import { SpecApprovals } from '../../src/services/spec-approvals';

import type { SpecKey } from '../../src/services/spec-service.types';

const KEY: SpecKey = { folderKey: 'folder', name: 'demo' };

function store(initial?: unknown) {
  let value = initial;
  return {
    get: () => value,
    update: (_key: string, next: unknown) => {
      value = next;
      return Promise.resolve();
    },
    value: () => value,
  };
}

describe('SpecApprovals', () => {
  it('starts empty and remembers what was approved, per spec', async () => {
    const approvals = new SpecApprovals(store());
    expect(approvals.read(KEY)).toEqual({});
    await approvals.write(KEY, { requirements: { approved: 'sha256:a', basedOn: undefined } });
    await approvals.write({ ...KEY, name: 'other' }, {});
    expect(approvals.read(KEY).requirements?.approved).toBe('sha256:a');
    expect(approvals.read({ ...KEY, name: 'other' })).toEqual({});
  });

  it('counts anything unreadable as not approved', () => {
    expect(new SpecApprovals(store('garbage')).read(KEY)).toEqual({});
    expect(
      new SpecApprovals(store({ 'folder\ndemo': { design: { approved: 7 } } })).read(KEY),
    ).toEqual({});
  });

  it('forgets the oldest specs, never the newest', async () => {
    const holder = store();
    const approvals = new SpecApprovals(holder);
    for (let index = 0; index < 205; index += 1) {
      await approvals.write({ ...KEY, name: `spec-${String(index)}` }, {});
    }
    const kept = Object.keys(holder.value() as Record<string, unknown>);
    expect(kept).toHaveLength(200);
    expect(kept).toContain('folder\nspec-204');
    expect(kept).not.toContain('folder\nspec-0');
  });
});
