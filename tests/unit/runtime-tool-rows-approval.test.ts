import { describe, expect, it, vi } from 'vitest';

import { ToolRows } from '../../src/services/runtime-tool-rows';

import type { ToolRowMessage } from '../../src/services/runtime-tool-rows';

vi.mock('vscode', () => ({
  l10n: { t: (message: string) => message },
}));

describe('tool row approval', () => {
  it('marks the asking row waiting, then running again when approved', () => {
    const posted: ToolRowMessage[] = [];
    const rows = new ToolRows((row) => posted.push(row));

    rows.requested({
      invocationId: 'c1',
      invocation: { toolName: 'workspace.files', operation: 'read', arguments: { path: 'a.ts' } },
    });

    expect(rows.waiting('c1')).toBe(true);
    const waiting = posted[posted.length - 1];
    expect(waiting?.state).toBe('waiting');
    expect(waiting?.reason).toBe('Waiting for your approval');

    expect(rows.answered('c1', true)).toBe(true);
    expect(posted[posted.length - 1]?.state).toBe('running');
  });
});
