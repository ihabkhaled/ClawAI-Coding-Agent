import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:fs/promises', () => ({
  realpath: vi.fn(async (value: string) => value),
}));

vi.mock('../../src/infrastructure/vscode-private-files', async () => {
  const { createPrivateGuard } = await import('../../src/core/private-files-guard');
  const { privateList } = await import('../../src/core/private-files');
  const list = privateList('.clawai/ignore', '', ['private/', '*.pem'], 'ignore-file');
  return {
    editorPrivateGuard: () => createPrivateGuard({ listsIn: (dir) => (dir === '' ? [list] : []) }),
  };
});

vi.mock('vscode', () => {
  const uri = (fsPath: string) => ({
    fsPath,
    path: fsPath.replaceAll('\\', '/'),
    scheme: 'file',
    toString: () => `file:///${fsPath.replaceAll('\\', '/')}`,
  });
  return {
    CancellationTokenSource: class CancellationTokenSource {
      readonly token = {};
      cancel = (): void => undefined;
      dispose = (): void => undefined;
    },
    FileType: { File: 1, Directory: 2 },
    RelativePattern: class RelativePattern {
      constructor(
        readonly base: { fsPath: string },
        readonly pattern: string,
      ) {}
    },
    Uri: {
      file: uri,
      joinPath: (base: { fsPath: string }, ...parts: string[]) =>
        uri([base.fsPath, ...parts].join('\\')),
    },
    workspace: {
      asRelativePath: (value: { path: string }) => value.path.replace('C:/workspace/', ''),
      findFiles: vi.fn(async () => []),
      fs: {
        readDirectory: vi.fn(async () => []),
        readFile: vi.fn(async () => new TextEncoder().encode('swordfish')),
      },
      textDocuments: [],
      workspaceFolders: [],
    },
  };
});

import { FileLeaseService, leaseOperations } from '../../src/core/file-lease';
import { VscodeFileTransactionAdapter } from '../../src/infrastructure/vscode-file-transaction-adapter';
import { VscodeFilesystemToolExecutor } from '../../src/infrastructure/vscode-filesystem-tool-executor';

import type { FileTransactionOperation } from '../../src/core/file-transaction';
import type {
  RuntimeJsonObject,
  ToolInvocation,
} from '../../src/core/runtime/runtime-tool-contracts';
import type { FileTransactionService } from '../../src/services/file-transaction-service';

const epochs = { account: 1, workspace: 1, target: 1, policy: 1 };

function invocation(
  runId: string,
  operation: string,
  arguments_: RuntimeJsonObject,
): ToolInvocation {
  return {
    schemaVersion: '2.0',
    invocationId: 'inv_01JZZZZZZZZZZZZZZZZZZZZZZZ',
    runId,
    turnId: 'turn_01JZZZZZZZZZZZZZZZZZZZZZZ',
    toolName: 'workspace.files',
    toolVersion: '2.0.0',
    operation,
    arguments: arguments_,
    targetId: 'target:workspace',
    epochs,
    idempotencyKey: 'idem_01JZZZZZZZZZZZZZZZZZZZZZZ',
    requestedAt: '2026-08-08T16:07:37.239Z',
  };
}

const RUN_A = 'run_01AAAAAAAAAAAAAAAAAAAAAAAA';
const RUN_B = 'run_01BBBBBBBBBBBBBBBBBBBBBBBB';

describe('two runs in one window writing the same file', () => {
  const apply = vi.fn(async () => ({ transactionId: 't', status: 'applied', touched: [] }));
  let executor: VscodeFilesystemToolExecutor;
  let leases: FileLeaseService;

  const create = (runId: string, path: string) =>
    executor.execute(invocation(runId, 'create', { rootKey: 'workspace-1', path, content: 'x' }));

  beforeEach(() => {
    vi.clearAllMocks();
    const adapter = new VscodeFileTransactionAdapter();
    adapter.registerRuntimeRoot('workspace-1', 'C:\\workspace');
    const transactions = {
      watch: vi.fn(async () => undefined),
      preview: vi.fn(async (transaction: unknown) => ({ transaction })),
      apply,
    } as unknown as FileTransactionService;
    leases = new FileLeaseService();
    executor = new VscodeFilesystemToolExecutor(
      adapter,
      transactions,
      { record: () => undefined },
      undefined,
      undefined,
      leases,
    );
  });

  it('lets the first run write and refuses the second in plain English', async () => {
    await create(RUN_A, 'src/a.ts');
    await expect(create(RUN_B, 'src/a.ts')).rejects.toThrow(
      'src/a.ts is being edited by another conversation. Wait for it to finish, then try again.',
    );
    expect(apply).toHaveBeenCalledTimes(1);
  });

  it('lets the second run in once the first run is done', async () => {
    await create(RUN_A, 'src/a.ts');
    leases.release(RUN_A);
    await create(RUN_B, 'src/a.ts');
    expect(apply).toHaveBeenCalledTimes(2);
  });

  it('lets both runs write different files, and one run write its file again', async () => {
    await create(RUN_A, 'src/a.ts');
    await create(RUN_B, 'src/b.ts');
    await create(RUN_A, 'src/a.ts');
    expect(apply).toHaveBeenCalledTimes(3);
  });

  it('lets exactly one of two racing runs write', async () => {
    const results = await Promise.allSettled([
      create(RUN_A, 'src/r.ts'),
      create(RUN_B, 'src/r.ts'),
    ]);
    expect(results.filter((one) => one.status === 'fulfilled')).toHaveLength(1);
    expect(apply).toHaveBeenCalledTimes(1);
  });

  it('takes over a lease whose run is gone', async () => {
    const gone = new FileLeaseService((runId) => runId !== RUN_A);
    gone.acquire(RUN_A, 'workspace-1/src/a.ts');
    expect(gone.acquire(RUN_B, 'workspace-1/src/a.ts')).toBe('granted');
    expect(gone.ownerOf('workspace-1/src/a.ts')).toBe(RUN_B);
  });

  it("lets a helper edit a file its own conversation already edited, and refuses another's", async () => {
    const owned = new FileLeaseService(
      () => true,
      (runId) => (runId === 'run-helper' ? RUN_A : runId),
    );
    const write = { kind: 'create', rootKey: 'root', path: 'src/a.ts' } as FileTransactionOperation;
    expect(leaseOperations(owned, RUN_A, [write])).toBeUndefined();
    expect(leaseOperations(owned, 'run-helper', [write])).toBeUndefined();
    expect(leaseOperations(owned, RUN_B, [write])).toContain('another conversation');
  });
});
