import { realpath } from 'node:fs/promises';

import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';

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

import { VscodeFileTransactionAdapter } from '../../src/infrastructure/vscode-file-transaction-adapter';
import { VscodeFilesystemToolExecutor } from '../../src/infrastructure/vscode-filesystem-tool-executor';
import { FileTransactionService } from '../../src/services/file-transaction-service';

import type {
  RuntimeJsonObject,
  ToolInvocation,
} from '../../src/core/runtime/runtime-tool-contracts';

const epochs = { account: 1, workspace: 1, target: 1, policy: 1 };

function invocation(operation: string, arguments_: RuntimeJsonObject): ToolInvocation {
  return {
    schemaVersion: '2.0',
    invocationId: 'inv_01JZZZZZZZZZZZZZZZZZZZZZZZ',
    runId: 'run_01JZZZZZZZZZZZZZZZZZZZZZZZ',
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

describe('private files in the editor file tools', () => {
  let executor: VscodeFilesystemToolExecutor;

  beforeEach(() => {
    vi.clearAllMocks();
    const adapter = new VscodeFileTransactionAdapter();
    adapter.registerRuntimeRoot('workspace-1', 'C:\\workspace');
    executor = new VscodeFilesystemToolExecutor(adapter, new FileTransactionService(adapter), {
      record: () => undefined,
    });
  });

  it.each(['read', 'stat'])(
    'refuses %s of a private file without opening it',
    async (operation) => {
      await expect(
        executor.execute(
          invocation(operation, { rootKey: 'workspace-1', path: 'private/notes.txt' }),
        ),
      ).rejects.toThrow(/private\/notes\.txt: this file is excluded by \.clawai\/ignore/u);
      expect(vscode.workspace.fs.readFile).not.toHaveBeenCalled();
    },
  );

  it('refuses a private file spelled with dots or another letter case', async () => {
    for (const path of ['PRIVATE/a.txt', 'Private/sub/A.TXT']) {
      await expect(
        executor.execute(invocation('read', { rootKey: 'workspace-1', path })),
      ).rejects.toThrow(/excluded by/u);
    }
  });

  it('refuses odd spellings of a private path before any file is opened', async () => {
    for (const path of ['src/../private/a.txt', 'private\\a.txt', 'private./a.txt']) {
      await expect(
        executor.execute(invocation('read', { rootKey: 'workspace-1', path })),
      ).rejects.toThrow();
    }
    expect(vscode.workspace.fs.readFile).not.toHaveBeenCalled();
  });

  it('refuses to list a private folder and leaves private names out of a listing', async () => {
    await expect(
      executor.execute(invocation('list', { rootKey: 'workspace-1', path: 'private' })),
    ).rejects.toThrow(/excluded by/u);
    vi.mocked(vscode.workspace.fs.readDirectory).mockResolvedValue([
      ['private', vscode.FileType.Directory],
      ['key.pem', vscode.FileType.File],
      ['index.ts', vscode.FileType.File],
    ]);
    const output = await executor.execute(invocation('list', { rootKey: 'workspace-1', path: '' }));
    expect(output.structured).toMatchObject({
      entries: [{ name: 'index.ts', type: vscode.FileType.File }],
      total: 1,
    });
  });

  it('leaves private files out of glob and never opens them in a search', async () => {
    vi.mocked(vscode.workspace.findFiles).mockResolvedValue([
      vscode.Uri.file('C:\\workspace\\private\\notes.txt'),
      vscode.Uri.file('C:\\workspace\\keys\\server.pem'),
      // Secret files no private list names here, which `read` refuses all the same.
      vscode.Uri.file('C:\\workspace\\.env'),
      vscode.Uri.file('C:\\workspace\\deploy\\id_rsa'),
      vscode.Uri.file('C:\\workspace\\src\\index.ts'),
    ]);
    const globbed = await executor.execute(
      invocation('glob', { rootKey: 'workspace-1', pattern: '**/*' }),
    );
    expect(globbed.structured).toMatchObject({ paths: ['src/index.ts'] });
    const searched = await executor.execute(
      invocation('search', { rootKey: 'workspace-1', query: 'swordfish' }),
    );
    expect(searched.structured).toMatchObject({
      results: [{ path: 'src/index.ts' }],
      scannedFiles: 1,
    });
    expect(vscode.workspace.fs.readFile).toHaveBeenCalledTimes(1);
  });

  it('drops a link that leaves the folder or ends at a secret', async () => {
    const targets: Record<string, string> = {
      'C:\\workspace\\notes.txt': 'C:\\workspace\\.env',
      'C:\\workspace\\out.txt': 'C:\\elsewhere\\passwords.txt',
      'C:\\workspace\\shortcut.txt': 'C:\\workspace\\private\\notes.txt',
    };
    vi.mocked(realpath).mockImplementation(
      async (value) => targets[String(value)] ?? String(value),
    );
    vi.mocked(vscode.workspace.findFiles).mockResolvedValue([
      vscode.Uri.file('C:\\workspace\\notes.txt'),
      vscode.Uri.file('C:\\workspace\\out.txt'),
      vscode.Uri.file('C:\\workspace\\shortcut.txt'),
      vscode.Uri.file('C:\\workspace\\src\\index.ts'),
    ]);

    const globbed = await executor.execute(
      invocation('glob', { rootKey: 'workspace-1', pattern: '**/*' }),
    );

    expect(globbed.structured).toMatchObject({ paths: ['src/index.ts'] });
    vi.mocked(realpath).mockImplementation(async (value) => String(value));
  });

  it('refuses to create, change or move a private file', async () => {
    const create = {
      transaction: {
        transactionId: 'tx-private-1',
        summary: 'try',
        operations: [
          {
            kind: 'create',
            rootKey: 'workspace-1',
            path: 'private/new.txt',
            content: 'x',
            beforeHash: null,
          },
        ],
      },
    };
    await expect(executor.execute(invocation('create', create))).rejects.toThrow(/excluded by/u);
    const rename = {
      transaction: {
        transactionId: 'tx-private-2',
        summary: 'try',
        operations: [
          {
            kind: 'rename',
            rootKey: 'workspace-1',
            path: 'src/index.ts',
            destination: 'keys/server.pem',
            beforeHash: `sha256:${'0'.repeat(64)}`,
          },
        ],
      },
    };
    await expect(executor.execute(invocation('rename', rename))).rejects.toThrow(/excluded by/u);
  });
});
