import { beforeEach, describe, expect, it, vi } from 'vitest';

const TAG = 'CLAW_DEBUG_0123456789ab';

const mocks = vi.hoisted(() => {
  class FakeUri {
    constructor(readonly path: string) {}
    static parse(value: string): FakeUri {
      return new FakeUri(value.replace('file://', ''));
    }
    static joinPath(base: FakeUri, ...parts: string[]): FakeUri {
      return new FakeUri([base.path, ...parts].join('/'));
    }
    toString(): string {
      return `file://${this.path}`;
    }
  }
  class FakeFileSystemError extends Error {
    constructor(readonly code: string) {
      super(code);
    }
  }
  return {
    FakeUri,
    FakeFileSystemError,
    disk: new Map<string, { text: string; mtime: number }>(),
    documents: [] as {
      uri: InstanceType<typeof FakeUri>;
      getText: () => string;
      isDirty: boolean;
      save: ReturnType<typeof vi.fn>;
    }[],
    openText: vi.fn(),
  };
});

vi.mock('vscode', () => ({
  Uri: mocks.FakeUri,
  FileSystemError: mocks.FakeFileSystemError,
  l10n: { t: (message: string) => message },
  workspace: {
    textDocuments: mocks.documents,
    findFiles: async () => [...mocks.disk.keys()].map((path) => new mocks.FakeUri(path)),
    getWorkspaceFolder: () => ({}),
    asRelativePath: (uri: { path: string }) => uri.path.replace('/work/', ''),
    openTextDocument: mocks.openText,
    fs: {
      stat: async (uri: { path: string }) => {
        const file = mocks.disk.get(uri.path);
        if (file === undefined) throw new mocks.FakeFileSystemError('FileNotFound');
        return { mtime: file.mtime, size: file.text.length };
      },
      readFile: async (uri: { path: string }) => {
        const file = mocks.disk.get(uri.path);
        if (file === undefined) throw new mocks.FakeFileSystemError('FileNotFound');
        return new TextEncoder().encode(file.text);
      },
    },
  },
}));

import { removeProbes, scanForProbes } from '../../src/services/debug-mode-files';

import type { DebugRecord } from '../../src/services/debug-mode.types';

const record: DebugRecord = { tag: TAG, startedAt: 1_000_000_000_000 };
const FRESH = record.startedAt + 1_000;

function source(extra = ''): string {
  return `function f(x) {\n  console.log('${TAG}', x);\n  return x;${extra}\n}\n`;
}

function host(options: { touched?: { rootKey: string; path: string }[]; applied?: boolean } = {}) {
  const previewAndApply = vi.fn(async (_plan: unknown) => ({ applied: options.applied ?? true }));
  return {
    previewAndApply,
    host: {
      logger: { warn: vi.fn() },
      safeEdits: { previewAndApply },
      studio: {
        transactions: { touchedFiles: options.touched ?? [] },
        files: { workspaceRootUri: (_key: string) => new mocks.FakeUri('/work') },
      },
      workspaceScope: {
        owns: (uri: { path: string }) => uri.path.startsWith('/work/'),
        relativePath: (uri: { path: string }) => uri.path.replace('/work/', ''),
      },
    } as never,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.disk.clear();
  mocks.documents.length = 0;
});

describe('scanForProbes', () => {
  it('finds a tagged line written by any tool, in a file changed during the session', async () => {
    mocks.disk.set('/work/a.ts', { text: source(), mtime: FRESH });
    mocks.disk.set('/work/b.ts', { text: 'const b = 1;\n', mtime: FRESH });
    const scan = await scanForProbes(host().host, record);
    expect(scan.complete).toBe(true);
    expect(scan.files).toHaveLength(1);
    expect(scan.files[0]?.label).toBe('a.ts');
    expect(scan.files[0]?.lines[0]).toMatchObject({ line: 2, removable: true });
  });

  it('skips a file older than the session, but searches one the agent edited', async () => {
    mocks.disk.set('/work/old.ts', { text: source(), mtime: 1 });
    expect((await scanForProbes(host().host, record)).files).toEqual([]);
    const tracked = host({ touched: [{ rootKey: 'r', path: 'old.ts' }] });
    expect((await scanForProbes(tracked.host, record)).files).toHaveLength(1);
  });

  it('reports a line the open editor holds but has not saved as one to save', async () => {
    mocks.disk.set('/work/a.ts', { text: source(), mtime: FRESH });
    mocks.documents.push({
      uri: new mocks.FakeUri('/work/a.ts'),
      getText: () => 'const clean = 1;\n',
      isDirty: true,
      save: vi.fn(),
    });
    const [file] = (await scanForProbes(host().host, record)).files;
    expect(file?.unsaved).toBe(true);
    expect(file?.lines.every(({ removable }) => !removable)).toBe(true);
  });

  it('leaves a file outside the selected folder to the user', async () => {
    mocks.disk.set('/other/a.ts', { text: source(), mtime: FRESH });
    const [file] = (await scanForProbes(host().host, record)).files;
    expect(file?.lines[0]?.removable).toBe(false);
  });

  it('is not complete when a tracked file is too big to read', async () => {
    mocks.disk.set('/work/big.ts', { text: 'x'.repeat(9 * 1_024 * 1_024), mtime: FRESH });
    const tracked = host({ touched: [{ rootKey: 'r', path: 'big.ts' }] });
    expect((await scanForProbes(tracked.host, record)).complete).toBe(false);
  });

  it('treats a file deleted since the search began as clean', async () => {
    const tracked = host({ touched: [{ rootKey: 'r', path: 'gone.ts' }] });
    expect(await scanForProbes(tracked.host, record)).toEqual({ files: [], complete: true });
  });
});

describe('removeProbes', () => {
  function open(_path: string, text: string, isDirty = false) {
    const save = vi.fn(async () => true);
    mocks.openText.mockResolvedValueOnce({ getText: () => text, isDirty, save });
    return save;
  }

  const file = {
    uri: 'file:///work/a.ts',
    label: 'a.ts',
    lines: [{ line: 2, text: 'x', removable: true }],
  };

  it('sends the cleaned file through the reviewed edit path and saves it', async () => {
    const { host: fake, previewAndApply } = host();
    const save = open('/work/a.ts', source());
    await removeProbes(fake, record, [file]);
    expect(previewAndApply).toHaveBeenCalledOnce();
    expect(previewAndApply.mock.calls[0]?.[0]).toMatchObject({
      files: [{ path: 'a.ts', operation: 'update', content: 'function f(x) {\n  return x;\n}\n' }],
    });
    expect(save).toHaveBeenCalledOnce();
  });

  it('does not save a file the user was editing', async () => {
    const { host: fake } = host();
    const save = open('/work/a.ts', source(), true);
    await removeProbes(fake, record, [file]);
    expect(save).not.toHaveBeenCalled();
  });

  it('saves nothing when the user declines the diff', async () => {
    const { host: fake } = host({ applied: false });
    const save = open('/work/a.ts', source());
    await removeProbes(fake, record, [file]);
    expect(save).not.toHaveBeenCalled();
  });

  it('never touches a line marked for the user to remove', async () => {
    const { host: fake, previewAndApply } = host();
    await removeProbes(fake, record, [
      { ...file, lines: [{ line: 2, text: 'x', removable: false }] },
    ]);
    expect(mocks.openText).not.toHaveBeenCalled();
    expect(previewAndApply).not.toHaveBeenCalled();
  });

  it('refuses a file outside the selected folder', async () => {
    const { host: fake, previewAndApply } = host();
    await removeProbes(fake, record, [{ ...file, uri: 'file:///other/a.ts' }]);
    expect(previewAndApply).not.toHaveBeenCalled();
  });

  it('removes nothing when the file no longer holds a removable line', async () => {
    const { host: fake, previewAndApply } = host();
    open('/work/a.ts', 'const clean = 1;\n');
    await removeProbes(fake, record, [file]);
    expect(previewAndApply).not.toHaveBeenCalled();
  });
});
