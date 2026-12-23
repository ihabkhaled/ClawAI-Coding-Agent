import { describe, expect, it } from 'vitest';

import { followedFile, followedLines } from '../../src/core/followed-file';

const HASH = `sha256:${'a'.repeat(64)}`;

function call(operation: string, args: Record<string, unknown>, toolName = 'workspace.files') {
  return { toolName, operation, arguments: args };
}

describe('followedFile', () => {
  it('takes the path and the lines of a read', () => {
    expect(
      followedFile(
        call('read', { rootKey: 'workspace-1', path: 'src/a.ts', startLine: 10, endLine: 20 }),
      ),
    ).toEqual({ rootKey: 'workspace-1', path: 'src/a.ts', lines: { start: 9, end: 19 } });
  });

  it('names no lines for a read of the whole file', () => {
    expect(followedFile(call('read', { rootKey: 'workspace-1', path: 'src/a.ts' }))).toEqual({
      rootKey: 'workspace-1',
      path: 'src/a.ts',
    });
  });

  it('takes the written text of a patch, also when it was sent as lines', () => {
    const transaction = {
      transactionId: 'tx-000001',
      summary: 'why',
      operations: [
        {
          kind: 'patch',
          rootKey: 'workspace-1',
          path: 'src/a.ts',
          beforeHash: HASH,
          hunks: [{ beforeLines: ['old'], afterLines: ['new', 'lines'] }],
        },
      ],
    };

    expect(followedFile(call('patch', { transaction }))).toEqual({
      rootKey: 'workspace-1',
      path: 'src/a.ts',
      writtenText: 'new\nlines',
    });
  });

  it('understands the flat form of a write', () => {
    expect(
      followedFile(call('create', { rootKey: 'workspace-1', path: 'b.ts', content: 'x' })),
    ).toEqual({ rootKey: 'workspace-1', path: 'b.ts' });
  });

  it('follows a renamed file to its new name', () => {
    expect(
      followedFile(call('rename', { rootKey: 'workspace-1', path: 'a.ts', destination: 'b.ts' })),
    ).toEqual({ rootKey: 'workspace-1', path: 'b.ts' });
  });

  it.each([
    ['a path that climbs out', 'read', { rootKey: 'workspace-1', path: '../other/a.ts' }],
    ['an absolute path', 'read', { rootKey: 'workspace-1', path: 'C:\\Windows\\win.ini' }],
    ['an environment file', 'read', { rootKey: 'workspace-1', path: '.env' }],
    ['a rename to outside', 'rename', { rootKey: 'r', path: 'a.ts', destination: '/etc/hosts' }],
    ['a delete', 'delete', { rootKey: 'workspace-1', path: 'a.ts' }],
    ['a folder', 'mkdir', { rootKey: 'workspace-1', path: 'src' }],
    ['a listing', 'list', { rootKey: 'workspace-1', path: 'src' }],
    ['a binary artifact', 'artifact', { rootKey: 'workspace-1', path: 'a.png' }],
    ['malformed base64', 'create', { rootKey: 'workspace-1', path: 'a.ts', contentBase64: '%%' }],
  ])('ignores %s', (_name, operation, args) => {
    expect(followedFile(call(operation, args))).toBeUndefined();
  });

  it('ignores other tools and values that are not a call', () => {
    const args = { rootKey: 'workspace-1', path: 'a.ts' };

    expect(followedFile(call('read', args, 'workspace.command'))).toBeUndefined();
    expect(followedFile(undefined)).toBeUndefined();
    expect(followedFile('read a.ts')).toBeUndefined();
  });
});

describe('followedLines', () => {
  const file = { rootKey: 'workspace-1', path: 'a.ts' };

  it('keeps the lines of a read inside the file', () => {
    expect(followedLines('a\nb\nc', { ...file, lines: { start: 1, end: 90 } })).toEqual({
      start: 1,
      end: 2,
    });
  });

  it('finds written text in a file with Windows line endings', () => {
    const patched = { ...file, writtenText: 'new\nlines\n' };

    expect(followedLines('a\r\nnew\r\nlines\r\nz', patched)).toEqual({ start: 1, end: 2 });
  });

  it('says nothing when the text is gone or was never named', () => {
    expect(followedLines('a', { ...file, writtenText: 'gone' })).toBeUndefined();
    expect(followedLines('a', file)).toBeUndefined();
  });
});
