import { describe, expect, it, vi } from 'vitest';

// Made-up folders; a path containing "private" stands in for a private file.
vi.mock('../../src/infrastructure/vscode-private-files', () => ({
  editorPrivateGuard: () => ({
    exclusionOf: () => undefined,
    assertAllowed: (path: string) => {
      if (path.includes('private')) throw new Error(`Private file refused: ${path}`);
    },
  }),
}));

vi.mock('vscode', () => ({
  CancellationTokenSource: class {
    readonly token = {};
    cancel = (): void => undefined;
    dispose = (): void => undefined;
  },
  FileType: { File: 1 },
  RelativePattern: class {
    readonly pattern = '';
  },
  Uri: { file: (fsPath: string) => ({ fsPath }), joinPath: () => ({}) },
  workspace: { textDocuments: [], workspaceFolders: [] },
}));

import { contentHash } from '../../src/core/file-transaction';
import { VscodeFilesystemToolExecutor } from '../../src/infrastructure/vscode-filesystem-tool-executor';
import { FileTransactionService } from '../../src/services/file-transaction-service';
import { ScopedSubAgentExecutor } from '../../src/services/runtime-sub-agent-executor';
import { subAgentInvocation as scopedInvocation, subAgentTask as task } from '../helpers/sub-agent';

import type { FileTransactionOperation } from '../../src/core/file-transaction';
import type {
  RuntimeJsonObject,
  ToolInvocation,
} from '../../src/core/runtime/runtime-tool-contracts';
import type { VscodeFileTransactionAdapter } from '../../src/infrastructure/vscode-file-transaction-adapter';
import type {
  FileSnapshot,
  FileTransactionAdapter,
  PreparedFileOperation,
} from '../../src/services/file-transaction-service';

const text = (value: string): Uint8Array => new TextEncoder().encode(value);

/** A tiny in-memory workspace: path to text. No disk. */
class MemoryAdapter implements FileTransactionAdapter {
  readonly files = new Map<string, string>();
  failOnWriteOf: string | undefined;
  rollbacks = 0;
  writes: string[] = [];

  isTrusted = (): boolean => true;
  saveIfDirty = async (): Promise<void> => undefined;
  rootUri = (rootKey: string): { toString(): string } => ({
    toString: () => `memory://${rootKey}`,
  });

  snapshot = async (operation: FileTransactionOperation): Promise<FileSnapshot> => {
    const content = this.files.get(operation.path);
    if (content === undefined)
      return { rootKey: operation.rootKey, path: operation.path, kind: 'missing', hash: null };
    return {
      rootKey: operation.rootKey,
      path: operation.path,
      kind: 'file',
      hash: contentHash(text(content)),
      bytes: text(content),
      text: content,
    };
  };

  apply = async (_tx: unknown, prepared: readonly PreparedFileOperation[]): Promise<void> => {
    for (const step of prepared) {
      if (step.operation.path === this.failOnWriteOf) throw new Error('disk full');
      if (step.operation.kind === 'delete') this.files.delete(step.operation.path);
      else if (step.afterText !== undefined) this.files.set(step.operation.path, step.afterText);
      this.writes.push(step.operation.path);
    }
  };

  rollback = async (_tx: unknown, prepared: readonly PreparedFileOperation[]): Promise<void> => {
    this.rollbacks += 1;
    for (const step of prepared) {
      if (step.before.kind === 'missing') this.files.delete(step.operation.path);
      else if (step.before.text !== undefined)
        this.files.set(step.operation.path, step.before.text);
    }
  };
}

function setup(seed: Record<string, string> = {}) {
  const adapter = new MemoryAdapter();
  for (const [path, content] of Object.entries(seed)) adapter.files.set(path, content);
  const executor = new VscodeFilesystemToolExecutor(
    adapter as unknown as VscodeFileTransactionAdapter,
    new FileTransactionService(adapter),
    { record: () => undefined },
  );
  return { adapter, executor };
}

const hashOf = (content: string): string => contentHash(text(content));

function call(operation: string, operations: RuntimeJsonObject[]): ToolInvocation {
  return {
    ...scopedInvocation('workspace.files', operation, {
      transaction: { transactionId: 'tx-multi-file-1', summary: 'several files', operations },
    }),
    toolVersion: '2.0.0',
  };
}

const create = (path: string, content = 'x'): RuntimeJsonObject => ({
  kind: 'create',
  rootKey: 'workspace-root',
  path,
  content,
  beforeHash: null,
});
const update = (path: string, beforeHash: string | null, content = 'new'): RuntimeJsonObject => ({
  kind: 'update',
  rootKey: 'workspace-root',
  path,
  content,
  beforeHash,
});

describe('one atomic change over several files', () => {
  it('creates three files in one call', async () => {
    const { adapter, executor } = setup();
    await executor.execute(call('create', [create('a.ts'), create('b.ts'), create('c.ts')]));
    expect([...adapter.files.keys()]).toEqual(['a.ts', 'b.ts', 'c.ts']);
  });

  it('removes files it created when the second write fails', async () => {
    const { adapter, executor } = setup();
    adapter.failOnWriteOf = 'b.ts';
    await expect(
      executor.execute(call('create', [create('a.ts'), create('b.ts'), create('c.ts')])),
    ).rejects.toThrow(/disk full/u);
    expect(adapter.writes).toEqual(['a.ts']);
    expect(adapter.files.size).toBe(0);
  });

  it('rolls back the files already written when a later write fails', async () => {
    const { adapter, executor } = setup({ 'a.ts': 'old-a', 'b.ts': 'old-b' });
    adapter.failOnWriteOf = 'b.ts';
    await expect(
      executor.execute(
        call('update', [update('a.ts', hashOf('old-a')), update('b.ts', hashOf('old-b'))]),
      ),
    ).rejects.toThrow(/disk full/u);
    expect(adapter.writes).toEqual(['a.ts']);
    expect(adapter.rollbacks).toBe(1);
    expect(adapter.files.get('a.ts')).toBe('old-a');
    expect(adapter.files.get('b.ts')).toBe('old-b');
  });

  it('refuses the whole call when a file changed after it was read', async () => {
    const { adapter, executor } = setup({ 'a.ts': 'old-a', 'b.ts': 'old-b' });
    const staleB = hashOf('old-b');
    adapter.files.set('b.ts', 'someone else edited this');
    await expect(
      executor.execute(call('update', [update('a.ts', hashOf('old-a')), update('b.ts', staleB)])),
    ).rejects.toThrow(/File changed after review: b\.ts/u);
    expect(adapter.writes).toEqual([]);
    expect(adapter.files.get('a.ts')).toBe('old-a');
  });

  it('refuses a mix of kinds and names the index and both kinds', async () => {
    const { adapter, executor } = setup({ 'b.ts': 'old-b' });
    await expect(
      executor.execute(
        call('update', [
          update('a.ts', hashOf('x')),
          { kind: 'delete', rootKey: 'workspace-root', path: 'b.ts', beforeHash: hashOf('old-b') },
        ]),
      ),
    ).rejects.toThrow(/operations\[1\]\.kind "delete"/u);
    expect(adapter.writes).toEqual([]);
  });

  it('refuses two operations on one path, ignoring case and slash style', async () => {
    const { adapter, executor } = setup();
    await expect(
      executor.execute(call('create', [create('src/a.ts'), create('SRC\\A.ts')])),
    ).rejects.toThrow(/more than once/u);
    expect(adapter.writes).toEqual([]);
  });

  it('refuses a rename whose destination is another operation path', async () => {
    const { executor } = setup({ 'a.ts': 'a' });
    await expect(
      executor.execute(
        call('rename', [
          {
            kind: 'rename',
            rootKey: 'workspace-root',
            path: 'a.ts',
            destination: 'b.ts',
            beforeHash: hashOf('a'),
          },
          {
            kind: 'rename',
            rootKey: 'workspace-root',
            path: 'c.ts',
            destination: 'B.ts',
            beforeHash: hashOf('c'),
          },
        ]),
      ),
    ).rejects.toThrow(/more than once/u);
  });

  it('refuses 21 operations and names the limit of 20', async () => {
    const { adapter, executor } = setup();
    const many = Array.from({ length: 21 }, (_item, index) => create(`f${String(index)}.ts`));
    await expect(executor.execute(call('create', many))).rejects.toThrow(/at most 20 files/u);
    expect(adapter.writes).toEqual([]);
  });

  it('accepts exactly 20 operations', async () => {
    const { adapter, executor } = setup();
    const many = Array.from({ length: 20 }, (_item, index) => create(`f${String(index)}.ts`));
    await executor.execute(call('create', many));
    expect(adapter.files.size).toBe(20);
  });

  it('refuses an update without a beforeHash, naming the file, and writes nothing', async () => {
    const { adapter, executor } = setup({ 'a.ts': 'old-a' });
    await expect(
      executor.execute(call('update', [update('a.ts', hashOf('old-a')), update('b.ts', null)])),
    ).rejects.toThrow(/whole file b\.ts.*read the file first/u);
    expect(adapter.writes).toEqual([]);
    expect(adapter.files.get('a.ts')).toBe('old-a');
  });

  it('applies a patch over two files', async () => {
    const { adapter, executor } = setup({ 'a.ts': 'one two', 'b.ts': 'three four' });
    const patch = (path: string, content: string, before: string, after: string) => ({
      kind: 'patch',
      rootKey: 'workspace-root',
      path,
      beforeHash: hashOf(content),
      hunks: [{ before, after }],
    });
    await executor.execute(
      call('patch', [
        patch('a.ts', 'one two', 'two', '2'),
        patch('b.ts', 'three four', 'four', '4'),
      ]),
    );
    expect(adapter.files.get('a.ts')).toBe('one 2');
    expect(adapter.files.get('b.ts')).toBe('three 4');
  });

  it('refuses the whole call when one of several paths is private', async () => {
    const { adapter, executor } = setup();
    await expect(
      executor.execute(call('create', [create('a.ts'), create('private/key.txt'), create('c.ts')])),
    ).rejects.toThrow(/Private file refused/u);
    expect(adapter.writes).toEqual([]);
    expect(adapter.files.size).toBe(0);
  });
});

describe('the same call through a sub-agent scope', () => {
  function scoped(seed: Record<string, string>, writeSet: string[]) {
    const { adapter, executor } = setup(seed);
    const telemetry = {
      changedPaths: new Set<string>(),
      artifacts: new Set<string>(),
      findings: [],
      tokens: 0,
      toolCalls: 0,
      modelTurns: 0,
      status: 'failed' as const,
    };
    const scope = new ScopedSubAgentExecutor(
      task('implement', [], writeSet, 'implementer'),
      executor,
      telemetry,
    );
    return { adapter, scope, telemetry };
  }

  it('applies several leased files together', async () => {
    const { adapter, scope, telemetry } = scoped({}, ['a.ts', 'b.ts']);
    await scope.execute(call('create', [create('a.ts'), create('b.ts')]));
    expect(adapter.files.size).toBe(2);
    expect([...telemetry.changedPaths].sort()).toEqual(['a.ts', 'b.ts']);
  });

  it('refuses everything when one operation is outside the write lease', async () => {
    const { adapter, scope, telemetry } = scoped({}, ['a.ts']);
    await expect(
      scope.execute(call('create', [create('a.ts'), create('other.ts')])),
    ).rejects.toThrow(/outside its lease/iu);
    expect(adapter.files.size).toBe(0);
    expect(telemetry.changedPaths.size).toBe(0);
  });

  it('refuses everything when one operation targets another worktree', async () => {
    const { adapter, scope } = scoped({}, ['a.ts', 'b.ts']);
    await expect(
      scope.execute(call('create', [create('a.ts'), { ...create('b.ts'), rootKey: 'elsewhere' }])),
    ).rejects.toThrow(/another worktree|leave its worktree/iu);
    expect(adapter.files.size).toBe(0);
  });

  it('refuses everything when one update has no read state', async () => {
    const { adapter, scope } = scoped({ 'a.ts': 'old-a', 'b.ts': 'old-b' }, ['a.ts', 'b.ts']);
    await expect(
      scope.execute(call('update', [update('a.ts', hashOf('old-a')), update('b.ts', null)])),
    ).rejects.toThrow(/read the file first/u);
    expect(adapter.writes).toEqual([]);
    expect(adapter.files.get('a.ts')).toBe('old-a');
  });
});
