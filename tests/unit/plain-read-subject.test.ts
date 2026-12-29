import { describe, expect, it } from 'vitest';

import { mayRepeat } from '../../src/core/plain-read';
import { subjectRoots } from '../../src/services/runtime-policy-v2-adapter-subject';

describe('the subject of a file call', () => {
  it('names every workspace folder a transaction touches', () => {
    expect(
      subjectRoots({
        transaction: { operations: [{ rootKey: 'workspace-1' }, { rootKey: 'workspace-2' }] },
      }),
    ).toEqual(['workspace-1', 'workspace-2']);
  });

  it('never repeats a write in another workspace folder', () => {
    const request = {
      mode: 'ASK',
      effect: 'workspace-write',
      risk: 'R1',
      subject: {
        tool: 'workspace.files',
        operation: 'write',
        paths: ['a.ts'],
        domains: [],
        otherRoot: true,
      },
    } as const;
    expect(mayRepeat(request as never, 'EXPLICIT_APPROVAL_REQUIRED', false)).toBe(false);
  });
});
