import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';

vi.mock('node:fs/promises', () => ({ realpath: vi.fn(async (value: string) => value) }));

vi.mock('../../src/infrastructure/vscode-private-files', () => ({
  editorPrivateGuard: () => ({ exclusionOf: () => undefined, assertAllowed: () => undefined }),
}));

const cancelled = vi.hoisted(() => ({ count: 0 }));

// The containment check compares real paths, so the fake disk uses the separator of the machine it runs on.
const disk = vi.hoisted(() =>
  process.platform === 'win32'
    ? { root: 'C:\\workspace', separator: '\\' }
    : { root: '/workspace', separator: '/' },
);
const onDisk = (...parts: string[]): string => [disk.root, ...parts].join(disk.separator);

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
      cancel = (): void => {
        cancelled.count += 1;
      };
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
        uri([base.fsPath, ...parts].join(disk.separator)),
    },
    workspace: {
      asRelativePath: (value: { path: string }) =>
        value.path.replace(`${disk.root.replaceAll('\\', '/')}/`, ''),
      findFiles: vi.fn(async () => []),
      fs: {
        stat: vi.fn(async () => ({ type: 2 })),
        readFile: vi.fn(async () => new TextEncoder().encode('nothing here')),
      },
      textDocuments: [],
      workspaceFolders: [],
    },
  };
});

import { resolveToolLimits } from '../../src/core/tool-limits';
import { VscodeFileTransactionAdapter } from '../../src/infrastructure/vscode-file-transaction-adapter';
import { VscodeFilesystemToolExecutor } from '../../src/infrastructure/vscode-filesystem-tool-executor';
import {
  WORKSPACE_SCAN_TIME_LIMIT_MS,
  WORKSPACE_SEARCH_READ_CONCURRENCY,
} from '../../src/infrastructure/workspace-scan.constants';
import { FileTransactionService } from '../../src/services/file-transaction-service';

import type {
  RuntimeJsonObject,
  ToolInvocation,
} from '../../src/core/runtime/runtime-tool-contracts';

function invocation(operation: string, arguments_: RuntimeJsonObject): ToolInvocation {
  return {
    schemaVersion: '2.0',
    invocationId: 'inv_01JZZZZZZZZZZZZZZZZZZZZZZZ',
    runId: 'run_01JZZZZZZZZZZZZZZZZZZZZZZZ',
    turnId: 'turn_01JZZZZZZZZZZZZZZZZZZZZZZ',
    toolName: 'workspace.files',
    toolVersion: '2.0.0',
    operation,
    arguments: { rootKey: 'workspace-1', ...arguments_ },
    targetId: 'target:workspace',
    epochs: { account: 1, workspace: 1, target: 1, policy: 1 },
    idempotencyKey: 'idem_01JZZZZZZZZZZZZZZZZZZZZZZ',
    requestedAt: '2026-12-23T16:31:12.000Z',
  };
}

const files = (count: number): vscode.Uri[] =>
  Array.from({ length: count }, (_entry, index) =>
    vscode.Uri.file(onDisk('src', `file-${String(index)}.js`)),
  );

const slowRead = (milliseconds: number, text: string) => () =>
  new Promise<Uint8Array>((resolve) => {
    setTimeout(() => {
      resolve(new TextEncoder().encode(text));
    }, milliseconds);
  });

describe('workspace search on a slow disk', () => {
  let executor: VscodeFilesystemToolExecutor;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    cancelled.count = 0;
    vi.mocked(vscode.workspace.findFiles).mockReset().mockResolvedValue([]);
    vi.mocked(vscode.workspace.fs.readFile)
      .mockReset()
      .mockResolvedValue(new TextEncoder().encode('nothing here'));
    const adapter = new VscodeFileTransactionAdapter();
    adapter.registerRuntimeRoot('workspace-1', disk.root);
    executor = new VscodeFilesystemToolExecutor(adapter, new FileTransactionService(adapter), {
      record: () => undefined,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // The live case: 0.12 s a file, read one by one, needed ten minutes for 5,000 files.
  it('answers in time with what it found instead of running into the tool limit', async () => {
    vi.mocked(vscode.workspace.findFiles).mockResolvedValue(files(5_000));
    vi.mocked(vscode.workspace.fs.readFile).mockImplementation(slowRead(120, 'has needle'));
    const started = Date.now();

    const pending = executor.execute(invocation('search', { query: 'absent' }));
    await vi.runAllTimersAsync();
    const output = await pending;

    expect(Date.now() - started).toBeLessThanOrEqual(WORKSPACE_SCAN_TIME_LIMIT_MS + 1_000);
    expect(output.structured?.scannedFiles).toBeGreaterThan(3_000);
    expect(output.structured).toMatchObject({ results: [], truncated: true });
    expect(output.structured?.note).toContain('Pass path');
  });

  it('stops sooner and says the real number when the user lowers the search time', async () => {
    const adapter = new VscodeFileTransactionAdapter();
    adapter.registerRuntimeRoot('workspace-1', disk.root);
    const quick = new VscodeFilesystemToolExecutor(
      adapter,
      new FileTransactionService(adapter),
      { record: () => undefined },
      undefined,
      () => resolveToolLimits({ searchTimeoutSeconds: 5 }),
    );
    vi.mocked(vscode.workspace.findFiles).mockResolvedValue(files(5_000));
    vi.mocked(vscode.workspace.fs.readFile).mockImplementation(slowRead(120, 'has needle'));
    const started = Date.now();

    const pending = quick.execute(invocation('search', { query: 'absent' }));
    await vi.runAllTimersAsync();
    const output = await pending;

    expect(Date.now() - started).toBeLessThanOrEqual(6_000);
    expect(output.structured?.note).toContain('Stopped after 5 seconds');
    expect(String(output.structured?.note)).not.toContain('20 seconds');
  });

  it('answers even when one file never finishes reading', async () => {
    vi.mocked(vscode.workspace.findFiles).mockResolvedValue(files(3));
    vi.mocked(vscode.workspace.fs.readFile).mockImplementation(() => new Promise(() => undefined));

    const pending = executor.execute(invocation('search', { query: 'needle' }));
    await vi.advanceTimersByTimeAsync(WORKSPACE_SCAN_TIME_LIMIT_MS);

    await expect(pending).resolves.toMatchObject({ structured: { truncated: true } });
  });

  it.each([
    ['glob', {}],
    ['search', { query: 'x' }],
  ])('stops a %s whose file listing never answers', async (operation, more) => {
    vi.mocked(vscode.workspace.findFiles).mockReturnValue(new Promise(() => undefined));

    const pending = executor.execute(invocation(operation, { pattern: '**/*', ...more }));
    const refused = expect(pending).rejects.toThrow(/more than 20 seconds.*Pass path/u);
    await vi.advanceTimersByTimeAsync(WORKSPACE_SCAN_TIME_LIMIT_MS);

    await refused;
    expect(cancelled.count).toBe(1);
  });

  it('lets go at once when the run is stopped in the middle of a read', async () => {
    vi.mocked(vscode.workspace.findFiles).mockResolvedValue(files(3));
    vi.mocked(vscode.workspace.fs.readFile).mockImplementation(() => new Promise(() => undefined));
    const stop = new AbortController();

    const pending = executor.execute(invocation('search', { query: 'needle' }), stop.signal);
    const refused = expect(pending).rejects.toThrow('stopped by the person');
    await vi.advanceTimersByTimeAsync(10);
    stop.abort(new Error('stopped by the person'));

    await refused;
  });

  it('keeps results in file order while reading side by side', async () => {
    vi.mocked(vscode.workspace.findFiles).mockResolvedValue(
      files(WORKSPACE_SEARCH_READ_CONCURRENCY),
    );
    let read = 0;
    vi.mocked(vscode.workspace.fs.readFile).mockImplementation(() => {
      read += 1;
      return slowRead(1_000 - read * 10, 'needle')();
    });

    const pending = executor.execute(invocation('search', { query: 'needle' }));
    await vi.runAllTimersAsync();
    const { structured } = await pending;

    expect((structured?.results as { path: string }[]).map((hit) => hit.path)).toEqual(
      files(WORKSPACE_SEARCH_READ_CONCURRENCY).map((uri) => vscode.workspace.asRelativePath(uri)),
    );
  });

  // The model's own call from the stuck run; it was refused as an unrecognized key.
  it.each([
    ['glob', {}],
    ['search', { query: 'onboarding' }],
  ])('takes a folder in path for %s', async (operation, more) => {
    await executor.execute(
      invocation(operation, { path: 'app/constants', pattern: '**/*', ...more }),
    );

    expect(vi.mocked(vscode.workspace.findFiles).mock.calls[0]?.[0]).toMatchObject({
      base: { fsPath: onDisk('app', 'constants') },
      pattern: '**/*',
    });
  });

  it('searches one file when path names a file', async () => {
    vi.mocked(vscode.workspace.fs.stat).mockResolvedValueOnce({
      type: vscode.FileType.File,
      ctime: 0,
      mtime: 0,
      size: 6,
    });
    vi.mocked(vscode.workspace.fs.readFile).mockResolvedValue(new TextEncoder().encode('needle'));

    const output = await executor.execute(
      invocation('search', { path: 'src/a.ts', query: 'needle' }),
    );

    expect(vscode.workspace.findFiles).not.toHaveBeenCalled();
    expect(output.structured?.results).toEqual([{ path: 'src/a.ts', line: 1, preview: 'needle' }]);
  });

  it('refuses a path outside the workspace', async () => {
    await expect(
      executor.execute(invocation('search', { path: '../other', query: 'needle' })),
    ).rejects.toThrow();
    expect(vscode.workspace.findFiles).not.toHaveBeenCalled();
  });

  it('spends the candidate cap on the wanted file types only', async () => {
    await executor.execute(invocation('search', { query: 'Module', fileTypes: ['ts'] }));

    expect(vi.mocked(vscode.workspace.findFiles).mock.calls[0]?.[0]).toMatchObject({
      pattern: expect.stringMatching(/^\*\*\/\*\.\{.*ts.*\}$/u),
    });
  });
});
