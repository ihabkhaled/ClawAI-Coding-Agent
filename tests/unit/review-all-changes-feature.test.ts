import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AppliedFeed } from '../../src/core/applied-feed';
import { contentHash } from '../../src/core/file-transaction';
import { FileTransactionService } from '../../src/services/file-transaction-service';

const host = vi.hoisted(() => {
  class FakeUri {
    constructor(readonly value: string) {}
    static parse(value: string): FakeUri {
      return new FakeUri(value);
    }
    static from({ scheme, path }: { scheme: string; path: string }): FakeUri {
      return new FakeUri(`${scheme}:${path}`);
    }
    static joinPath(base: FakeUri, ...parts: string[]): FakeUri {
      return new FakeUri([base.value, ...parts].join('/'));
    }
    toString(): string {
      return this.value;
    }
  }
  return {
    FakeUri,
    commands: new Map<string, () => Promise<void>>(),
    provider: {
      current: undefined as { provideTextDocumentContent(uri: unknown): string } | undefined,
    },
    foldersChanged: { fire: (): void => undefined },
    notice: {
      value: undefined as boolean | undefined,
      repository: undefined as boolean | undefined,
    },
    execute: vi.fn(),
    workspace: { isTrusted: true },
    window: {
      showInformationMessage: vi.fn(),
      showWarningMessage: vi.fn(),
      showErrorMessage: vi.fn(),
      showQuickPick: vi.fn(),
    },
  };
});

vi.mock('vscode', () => ({
  Uri: host.FakeUri,
  l10n: {
    t: (message: string, ...args: string[]) =>
      message.replace(/\{(\d)\}/gu, (_match, index: string) => args[Number(index)] ?? ''),
  },
  commands: {
    registerCommand: (id: string, run: () => Promise<void>) => {
      host.commands.set(id, run);
      return { dispose: vi.fn() };
    },
    executeCommand: host.execute,
  },
  window: host.window,
  workspace: {
    get isTrusted() {
      return host.workspace.isTrusted;
    },
    asRelativePath: (uri: { value: string }) => uri.value.replace('file:///one/', ''),
    getConfiguration: () => ({
      inspect: () => ({
        globalValue: host.notice.value,
        workspaceValue: host.notice.repository,
      }),
    }),
    getWorkspaceFolder: (uri: { value: string }) =>
      uri.value.startsWith('file:///one/') ? {} : undefined,
    onDidChangeWorkspaceFolders: (listener: () => void) => {
      host.foldersChanged.fire = listener;
      return { dispose: vi.fn() };
    },
    registerTextDocumentContentProvider: (_scheme: string, provider: never) => {
      host.provider.current = provider;
      return { dispose: vi.fn() };
    },
  },
}));

const { registerReviewAllChanges } =
  await import('../../src/services/features/review-all-changes-feature');

import type { FeatureHost } from '../../src/services/feature-host.types';
import type { FileTransactionAdapter } from '../../src/services/file-transaction-service';
import type { EditReview } from '../../src/services/safe-edit-service';

type Resource = [unknown, unknown, unknown];

const encoder = new TextEncoder();
const ROOTS: Readonly<Record<string, string>> = {
  'workspace-1': 'file:///one',
  worktree: 'file:///storage/worktree',
};

function setup(initial: Readonly<Record<string, string>> = {}) {
  const disk = new Map<string, Uint8Array>(
    Object.entries(initial).map(([path, text]) => [path, encoder.encode(text)]),
  );
  const adapter: FileTransactionAdapter = {
    isTrusted: () => true,
    saveIfDirty: async () => undefined,
    snapshot: async ({ rootKey, path }) => {
      const bytes = disk.get(path);
      return bytes === undefined
        ? { rootKey, path, kind: 'missing', hash: null }
        : {
            rootKey,
            path,
            kind: 'file',
            hash: contentHash(bytes),
            bytes,
            text: new TextDecoder().decode(bytes),
          };
    },
    apply: async (_transaction, prepared) => {
      for (const { operation, afterBytes } of prepared) {
        if (operation.kind === 'rename') {
          disk.set(operation.destination, disk.get(operation.path) ?? new Uint8Array());
          disk.delete(operation.path);
        } else if (operation.kind === 'delete') disk.delete(operation.path);
        else if (afterBytes !== undefined) disk.set(operation.path, afterBytes);
      }
    },
    rollback: async () => undefined,
  };
  const transactions = new FileTransactionService(adapter);
  const edits = new AppliedFeed<EditReview>();
  const listeners: ((snapshot: unknown) => void)[] = [];
  const publish = (
    active: readonly string[],
    runs: Readonly<Record<string, string>> = {},
  ): void => {
    for (const listener of listeners) {
      listener({
        user: { id: 'user' },
        generationQueue: { active: active.map((kind) => ({ kind })) },
        runtime: {
          runs: Object.fromEntries(
            Object.entries(runs).map(([runId, status]) => [runId, { runId, status }]),
          ),
        },
      });
    }
  };
  registerReviewAllChanges({
    logger: { warn: vi.fn(), error: vi.fn() },
    state: {
      subscribe: (listener: (snapshot: unknown) => void) => {
        listeners.push(listener);
        return () => undefined;
      },
    },
    safeEdits: { onDidApply: edits },
    studio: {
      transactions,
      externalOutputs: { resolve: () => undefined },
      files: {
        rootUri: (key: string) => new host.FakeUri(ROOTS[key] ?? 'file:///one'),
        snapshot: adapter.snapshot,
      },
    },
  } as unknown as FeatureHost);
  let next = 0;
  const apply = async (operation: Record<string, unknown>): Promise<void> => {
    next += 1;
    const { path } = operation as { path: string };
    const bytes = disk.get(path);
    await transactions.apply(
      await transactions.preview({
        transactionId: `transaction-${String(next)}`,
        summary: 'Edit',
        operations: [
          {
            rootKey: 'workspace-1',
            beforeHash: bytes === undefined ? null : contentHash(bytes),
            ...operation,
          },
        ],
      }),
    );
  };
  const read = (path: string): string | undefined => {
    const bytes = disk.get(path);
    return bytes === undefined ? undefined : new TextDecoder().decode(bytes);
  };
  return { apply, disk, edits, publish, read };
}

async function run(command: string): Promise<void> {
  await host.commands.get(command)?.();
}

function openedResources(): Resource[] {
  return (host.execute.mock.calls.at(-1)?.[2] ?? []) as Resource[];
}

function sideText(uri: unknown): string {
  return host.provider.current?.provideTextDocumentContent(uri) ?? '';
}

function pickLabel(label: string): void {
  host.window.showQuickPick.mockImplementation(async (items: { label: string }[]) =>
    items.find((item) => item.label === label),
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  host.commands.clear();
  host.workspace.isTrusted = true;
  host.notice.value = undefined;
  host.notice.repository = undefined;
  host.window.showInformationMessage.mockResolvedValue(undefined);
  host.window.showWarningMessage.mockResolvedValue(undefined);
  host.window.showErrorMessage.mockResolvedValue(undefined);
});

describe('review all changes', () => {
  it('opens Runtime V2 edits in one tab, key files first, against the content before the run', async () => {
    const { apply, publish } = setup({ 'src/a.ts': 'not committed', 'old.md': 'old' });
    publish(['agent']);
    await apply({ kind: 'create', path: 'package-lock.json', content: '{}' });
    await apply({ kind: 'delete', path: 'old.md' });
    await apply({ kind: 'update', path: 'src/a.ts', content: 'changed' });
    publish([]);

    await run('clawAI.reviewAllChanges');

    expect(host.execute).toHaveBeenCalledWith(
      'vscode.changes',
      expect.any(String),
      expect.any(Array),
    );
    const resources = openedResources();
    expect(resources.map(([file]) => String(file))).toEqual([
      'file:///one/src/a.ts',
      'file:///one/old.md',
      'file:///one/package-lock.json',
    ]);
    const [edited, deleted, created] = resources;
    expect(sideText(edited?.[1])).toBe('not committed');
    expect(String(edited?.[2])).toBe('file:///one/src/a.ts');
    expect(sideText(deleted?.[1])).toBe('old');
    expect(deleted?.[2]).toBeUndefined();
    expect(created?.[1]).toBeUndefined();
  });

  it('shows reviewed edit plans too', async () => {
    const { disk, edits, publish } = setup({ 'a.ts': 'after' });
    publish(['agent']);
    await edits.announce({
      workspaceFolderUri: 'file:///one',
      previews: [{ path: 'a.ts', before: 'before', after: 'after' }],
    });
    expect(disk.size).toBe(1);
    await run('clawAI.reviewAllChanges');
    expect(sideText(openedResources()[0]?.[1])).toBe('before');
  });

  it('offers the review once when the run ends, and keeps it through a run that changes nothing', async () => {
    const { apply, publish } = setup();
    publish(['agent']);
    await apply({ kind: 'create', path: 'a.ts', content: 'a' });
    expect(host.window.showInformationMessage).not.toHaveBeenCalled();
    publish([]);
    publish([]);
    await vi.waitFor(() => {
      expect(host.window.showInformationMessage).toHaveBeenCalledWith(
        'Files changed by ClawAI: 1.',
        'Review changes',
      );
    });
    publish(['chat']);
    publish([]);
    expect(host.window.showInformationMessage).toHaveBeenCalledTimes(1);
    await run('clawAI.reviewAllChanges');
    expect(openedResources()).toHaveLength(1);
  });

  it('starts again with the next run that changes a file, a resumed one included', async () => {
    const { apply, publish } = setup();
    publish(['agent']);
    await apply({ kind: 'create', path: 'a.ts', content: 'a' });
    publish([]);
    publish([], { resumed: 'running' });
    await apply({ kind: 'create', path: 'b.ts', content: 'b' });
    publish([], { resumed: 'completed' });
    await run('clawAI.reviewAllChanges');
    expect(openedResources().map(([file]) => String(file))).toEqual(['file:///one/b.ts']);
  });

  it('stays quiet when the notice is switched off', async () => {
    host.notice.value = false;
    const { apply, publish } = setup();
    publish(['agent']);
    await apply({ kind: 'create', path: 'a.ts', content: 'a' });
    publish([]);
    await new Promise((resolve) => setImmediate(resolve));
    expect(host.window.showInformationMessage).not.toHaveBeenCalled();
  });

  it('shows the notice by default, and a repository cannot switch it off', async () => {
    host.notice.repository = false;
    const { apply, publish } = setup();
    publish(['agent']);
    await apply({ kind: 'create', path: 'a.ts', content: 'a' });
    publish([]);
    await vi.waitFor(() => {
      expect(host.window.showInformationMessage).toHaveBeenCalledWith(
        'Files changed by ClawAI: 1.',
        'Review changes',
      );
    });
  });

  it('shows the notice when the user turned it on explicitly', async () => {
    host.notice.value = true;
    const { apply, publish } = setup();
    publish(['agent']);
    await apply({ kind: 'create', path: 'a.ts', content: 'a' });
    publish([]);
    await vi.waitFor(() => {
      expect(host.window.showInformationMessage).toHaveBeenCalledTimes(1);
    });
  });

  it('with the notice off the review command still opens the changes', async () => {
    host.notice.value = false;
    const { apply, publish } = setup();
    publish(['agent']);
    await apply({ kind: 'create', path: 'a.ts', content: 'a' });
    publish([]);
    await run('clawAI.reviewAllChanges');
    expect(openedResources()).toHaveLength(1);
    expect(host.window.showInformationMessage).not.toHaveBeenCalledWith(
      'Files changed by ClawAI: 1.',
      'Review changes',
    );
  });

  it('leaves out a sub-agent worktree outside the workspace', async () => {
    const { apply } = setup();
    await apply({ kind: 'create', path: 'a.ts', content: 'a', rootKey: 'worktree' });
    await run('clawAI.reviewAllChanges');
    expect(host.execute).not.toHaveBeenCalled();
  });

  it('does nothing in an untrusted workspace and forgets when the folders change', async () => {
    const { apply } = setup();
    await apply({ kind: 'create', path: 'a.ts', content: 'a' });
    host.workspace.isTrusted = false;
    await run('clawAI.reviewAllChanges');
    host.workspace.isTrusted = true;
    host.foldersChanged.fire();
    await run('clawAI.reviewAllChanges');
    expect(host.execute).not.toHaveBeenCalled();
  });

  it('cannot smuggle a link into a notice through a file name', async () => {
    const { apply } = setup();
    await apply({ kind: 'create', path: '[open](evil).png', content: 'a\0b' });
    await run('clawAI.reviewAllChanges');
    const message = String(host.window.showInformationMessage.mock.calls[0]?.[0]);
    expect(message).toContain('Not opened');
    expect(message).not.toContain('](');
  });
});

describe('undo from the review', () => {
  it('undoes one file and leaves the others', async () => {
    const { apply, read } = setup({ 'a.ts': 'one', 'b.ts': 'one' });
    await apply({ kind: 'update', path: 'a.ts', content: 'two' });
    await apply({ kind: 'update', path: 'b.ts', content: 'two' });
    pickLabel('a.ts');
    await run('clawAI.undoReviewedChanges');
    expect([read('a.ts'), read('b.ts')]).toEqual(['one', 'two']);
    await run('clawAI.reviewAllChanges');
    expect(openedResources().map(([file]) => String(file))).toEqual(['file:///one/b.ts']);
  });

  it('undoes everything after a confirmation, renames and new files included', async () => {
    const { apply, disk, read } = setup({ 'a.ts': 'one', 'c.ts': 'moved' });
    await apply({ kind: 'update', path: 'a.ts', content: 'two' });
    await apply({ kind: 'create', path: 'new.ts', content: 'new' });
    await apply({ kind: 'rename', path: 'c.ts', destination: 'd.ts' });
    pickLabel('All files');
    await run('clawAI.undoReviewedChanges');
    expect(read('a.ts')).toBe('two');

    host.window.showWarningMessage.mockResolvedValue('Undo');
    await run('clawAI.undoReviewedChanges');
    expect([...disk.keys()].sort()).toEqual(['a.ts', 'c.ts']);
    expect([read('a.ts'), read('c.ts')]).toEqual(['one', 'moved']);
  });

  it('refuses a file that changed since, and writes nothing', async () => {
    const { apply, disk, read } = setup({ 'a.ts': 'one' });
    await apply({ kind: 'update', path: 'a.ts', content: 'two' });
    disk.set('a.ts', encoder.encode('two and mine'));
    pickLabel('a.ts');
    await run('clawAI.undoReviewedChanges');
    expect(read('a.ts')).toBe('two and mine');
    expect(host.window.showWarningMessage).toHaveBeenCalledWith(
      'Not undone: a.ts. Also edited outside ClawAI.',
    );
  });

  it('refuses a file that changes while the question is open', async () => {
    const { apply, disk, read } = setup({ 'a.ts': 'one' });
    await apply({ kind: 'update', path: 'a.ts', content: 'two' });
    host.window.showQuickPick.mockImplementation(async (items: { label: string }[]) => {
      disk.set('a.ts', encoder.encode('typed meanwhile'));
      return items[0];
    });
    await run('clawAI.undoReviewedChanges');
    expect(read('a.ts')).toBe('typed meanwhile');
  });

  it('waits for a running request', async () => {
    const { apply, publish, read } = setup({ 'a.ts': 'one' });
    publish(['agent']);
    await apply({ kind: 'update', path: 'a.ts', content: 'two' });
    await run('clawAI.undoReviewedChanges');
    expect(host.window.showQuickPick).not.toHaveBeenCalled();
    expect(read('a.ts')).toBe('two');
  });
});
