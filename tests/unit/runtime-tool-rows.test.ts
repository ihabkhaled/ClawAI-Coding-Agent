import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...values: (number | string)[]) =>
      values.reduce<string>(
        (result, value, index) => result.replace(`{${String(index)}}`, String(value)),
        message,
      ),
  },
}));

import { ToolRows } from '../../src/services/runtime-tool-rows';

import type { ToolRowMessage } from '../../src/services/runtime-tool-rows';

function harness(): { rows: ToolRows; posted: ToolRowMessage[] } {
  const posted: ToolRowMessage[] = [];
  return { rows: new ToolRows((row) => posted.push(row)), posted };
}

function requested(
  toolName: string,
  operation: string,
  args: Record<string, unknown>,
  callId = 'call-1',
): Record<string, unknown> {
  return {
    invocationId: callId,
    toolName,
    operation,
    invocation: { toolName, operation, arguments: args },
  };
}

/**
 * One row per call, rewritten in place.
 *
 * The timeline used to append a line per event, so the same call appeared
 * three times and the reader had to match them up by eye. The identifier that
 * makes the rewrite possible is what these tests are about. The other half is
 * the meta: a row may say lines, matches, an exit status or a duration, and it
 * must never say bytes, a receipt id or the word "succeeded".
 */
describe('ToolRows', () => {
  it('posts one row for the request and updates the same callId on completion', () => {
    const { rows, posted } = harness();
    rows.requested(requested('workspace.files', 'read', { path: 'src/app.ts' }));
    rows.completed({ invocationId: 'call-1', status: 'succeeded', receipt: { durationMs: 12 } });

    expect(posted).toHaveLength(2);
    expect(posted[0]?.callId).toBe('call-1');
    expect(posted[1]?.callId).toBe('call-1');
    expect(posted[0]?.state).toBe('running');
    expect(posted[1]?.state).toBe('done');
    expect(posted[1]?.verb).toBe('Read');
    expect(posted[1]?.subject).toBe('app.ts');
  });

  it('shows the lines a partial read covered', () => {
    const { rows, posted } = harness();
    rows.requested(
      requested('workspace.files', 'read', { path: 'src/app.ts', startLine: 1, endLine: 40 }),
    );
    rows.completed({ invocationId: 'call-1', status: 'succeeded', receipt: {} });

    expect(posted[1]?.meta).toBe('lines 1-40');
  });

  it('shows how many things a search found', () => {
    const { rows, posted } = harness();
    rows.requested(requested('workspace.files', 'search', { query: 'describeRow' }));
    rows.completed({
      invocationId: 'call-1',
      status: 'succeeded',
      outcome: { kind: 'count', label: '', value: 4, reason: '' },
      receipt: {},
    });

    expect(posted[1]?.meta).toBe('4 matches');
  });

  it('shows a failing exit status and marks the row failed', () => {
    const { rows, posted } = harness();
    rows.requested(
      requested('workspace.command', 'run', { executable: 'npm', arguments: ['test'] }),
    );
    rows.completed({
      invocationId: 'call-1',
      status: 'succeeded',
      outcome: { kind: 'code', label: '', value: 1, reason: '' },
      receipt: { durationMs: 8_000 },
    });

    expect(posted[1]?.state).toBe('failed');
    expect(posted[1]?.meta).toBe('exit 1 · 8s');
  });

  it('never shows bytes, a receipt id or the word succeeded', () => {
    const { rows, posted } = harness();
    rows.requested(requested('workspace.files', 'list', { path: 'src/' }));
    rows.completed({
      invocationId: 'call-1',
      status: 'succeeded',
      receipt: { durationMs: 38, outputBytes: 412, receiptId: 'receipt.9f3' },
    });

    const shown = JSON.stringify(posted[1]);
    expect(shown).not.toContain('412');
    expect(shown).not.toContain('receipt.9f3');
    expect(shown).not.toContain('succeeded');
    expect(posted[1]?.meta).toBe('');
  });

  it('marks the open row waiting, then running again once answered', () => {
    const { rows, posted } = harness();
    rows.requested(requested('workspace.command', 'run', { executable: 'npm' }));
    expect(rows.waiting('call-1')).toBe(true);
    expect(rows.answered('call-1', true)).toBe(true);

    expect(posted.map((row) => row.state)).toEqual(['running', 'waiting', 'running']);
    expect(posted.every((row) => row.callId === 'call-1')).toBe(true);
  });

  it('says nothing about waiting when no row is open', () => {
    const { rows, posted } = harness();

    expect(rows.waiting('call-1')).toBe(false);
    expect(rows.answered(undefined, true)).toBe(false);
    expect(posted).toHaveLength(0);
  });

  it('marks the call that asked, not the newest of two parallel ones', () => {
    const { rows, posted } = harness();
    rows.requested(requested('workspace.files', 'delete', { path: 'a.ts' }, 'call-1'));
    rows.requested(requested('workspace.files', 'read', { path: 'b.ts' }, 'call-2'));

    rows.waiting('call-1');
    rows.answered('call-1', true);

    expect(posted.slice(2).map((row) => [row.callId, row.state])).toEqual([
      ['call-1', 'waiting'],
      ['call-1', 'running'],
    ]);
  });

  it.each(['failed', 'denied', 'timed-out'])('never says Deleted on a %s delete', (status) => {
    const { rows, posted } = harness();
    rows.requested(requested('workspace.files', 'delete', { path: 'app.ts' }));
    rows.completed({ invocationId: 'call-1', status });

    expect(posted[1]).toMatchObject({ state: 'failed', verb: 'Deleting' });
  });

  it('never says Deleted on a rejected approval', () => {
    const { rows, posted } = harness();
    rows.requested(requested('workspace.files', 'delete', { path: 'app.ts' }));
    rows.answered('call-1', false);

    expect(posted[1]).toMatchObject({ state: 'failed', verb: 'Deleting' });
  });

  it('leaves no row spinning when the run is stopped', () => {
    const { rows, posted } = harness();
    rows.requested(requested('workspace.files', 'read', { path: 'a.ts' }, 'call-1'));
    rows.requested(requested('workspace.files', 'read', { path: 'b.ts' }, 'call-2'));
    rows.stopOpen();

    const stopped = posted.filter((row) => row.state === 'stopped');
    expect(stopped.map((row) => row.callId)).toEqual(['call-1', 'call-2']);
  });

  it('ignores a completion for a call it never saw requested', () => {
    // A replayed stream, or one that began mid-run. An orphan row would name
    // a call the reader never saw start.
    const { rows, posted } = harness();

    expect(rows.completed({ invocationId: 'call-9', status: 'succeeded' })).toBe(false);
    expect(posted).toHaveLength(0);
  });
});
