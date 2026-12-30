import { describe, expect, it } from 'vitest';

import { workspaceFileArguments } from '../../src/core/file-transaction-repair';

const HASH = `sha256:${'a'.repeat(64)}`;
const call = (operation: string, args: Record<string, unknown>) =>
  ({ operation, invocationId: 'invocation:1', arguments: args }) as never;
const wrapped = (operations: unknown[]) => ({
  transaction: { transactionId: 'transaction-1', summary: 's', operations },
});

describe('the arguments of a file call', () => {
  it('wraps a delete sent at the top level, keeping the hash it read', () => {
    const args = { path: 'a.txt', beforeHash: HASH };
    expect(workspaceFileArguments(call('delete', args), 'workspace-1')).toEqual({
      transaction: {
        transactionId: 'flat-invocation:1',
        summary: 'delete a.txt',
        operations: [{ kind: 'delete', path: 'a.txt', beforeHash: HASH, rootKey: 'workspace-1' }],
      },
    });
  });

  it('gives the same answer for a replayed call', () => {
    const args = { path: 'a.txt', beforeHash: HASH };
    expect(workspaceFileArguments(call('delete', args), undefined)).toEqual(
      workspaceFileArguments(call('delete', args), undefined),
    );
  });

  it('names the only folder for a read, and no folder when there are several', () => {
    expect(workspaceFileArguments(call('list', { path: '' }), 'workspace-1')).toEqual({
      path: '',
      rootKey: 'workspace-1',
    });
    expect(workspaceFileArguments(call('list', { path: '' }), undefined)).toEqual({ path: '' });
  });

  it('keeps a folder the call named', () => {
    const args = { path: 'a', rootKey: 'workspace-2' };
    expect(workspaceFileArguments(call('stat', args), 'workspace-1')).toEqual(args);
  });

  const patch = { kind: 'patch', rootKey: 'workspace-1', path: 'a', beforeHash: HASH };
  const lines = { beforeLines: ['x'], afterLines: ['y'] };

  it('drops patch lines that only repeat the hunk', () => {
    const args = wrapped([{ ...patch, ...lines, hunks: [lines] }]);
    expect(workspaceFileArguments(call('patch', args), undefined)).toEqual(
      wrapped([{ ...patch, hunks: [lines] }]),
    );
  });

  it('moves patch lines into the hunk when there is none', () => {
    const args = wrapped([{ ...patch, ...lines }]);
    expect(workspaceFileArguments(call('patch', args), undefined)).toEqual(
      wrapped([{ ...patch, hunks: [lines] }]),
    );
  });

  it('leaves patch lines that disagree with the hunk, so the call is refused', () => {
    const args = wrapped([{ ...patch, ...lines, hunks: [{ ...lines, afterLines: ['z'] }] }]);
    expect(workspaceFileArguments(call('patch', args), undefined)).toEqual(args);
  });

  it('leaves a folder-and-path call in the shape it was sent', () => {
    expect(workspaceFileArguments(call('mkdir', { path: 'a' }), 'workspace-1')).toEqual({
      path: 'a',
      rootKey: 'workspace-1',
    });
  });

  it('adds no hash a write did not send', () => {
    const result = workspaceFileArguments(call('delete', { path: 'a', note: 1 }), 'workspace-1');
    expect(JSON.stringify(result)).not.toContain('beforeHash');
  });
});
