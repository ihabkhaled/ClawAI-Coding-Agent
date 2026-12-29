import { vi } from 'vitest';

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

const { appliedEditId } = await import('../../src/core/applied-edit-id');
const { registerReviewAllChanges } =
  await import('../../src/services/features/review-all-changes-feature');

import type { FeatureHost } from '../../src/services/feature-host.types';
import type { FileTransactionAdapter } from '../../src/services/file-transaction-service';
import type { EditReview } from '../../src/services/safe-edit-service';
import type { ChatExtraHandler } from '../../src/webview/chat-extras.types';

type Resource = [unknown, unknown, unknown];

export const encoder = new TextEncoder();
const ROOTS: Readonly<Record<string, string>> = {
  'workspace-1': 'file:///one',
  worktree: 'file:///storage/worktree',
};

export function setup(initial: Readonly<Record<string, string>> = {}) {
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
  const handlers = new Map<string, ChatExtraHandler>();
  const reply = vi.fn(async (_payload: unknown) => undefined);
  const ask = async (payload: unknown): Promise<void> => {
    const id = 'change' in (payload as object) ? 'tool-detail' : 'turn-summary';
    await handlers.get(id)?.(payload, { sessionId: 's', reply });
  };
  registerReviewAllChanges({
    chatView: {
      extras: {
        on: (id: string, handler: ChatExtraHandler) => {
          handlers.set(id, handler);
          return { dispose: vi.fn() };
        },
      },
    },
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
  /** Returns the host's id of the applied edit; `transactionId` is what a model chose. */
  const apply = async (
    operation: Record<string, unknown>,
    transactionId?: string,
  ): Promise<string> => {
    next += 1;
    const { path } = operation as { path: string };
    const bytes = disk.get(path);
    const preview = await transactions.preview({
      transactionId: transactionId ?? `transaction-${String(next)}`,
      summary: 'Edit',
      operations: [
        {
          rootKey: 'workspace-1',
          beforeHash: bytes === undefined ? null : contentHash(bytes),
          ...operation,
        },
      ],
    });
    await transactions.apply(preview);
    return appliedEditId(preview);
  };
  const read = (path: string): string | undefined => {
    const bytes = disk.get(path);
    return bytes === undefined ? undefined : new TextDecoder().decode(bytes);
  };
  return { apply, ask, disk, edits, publish, read, reply };
}

export async function run(command: string): Promise<void> {
  await host.commands.get(command)?.();
}

export function openedResources(): Resource[] {
  return (host.execute.mock.calls.at(-1)?.[2] ?? []) as Resource[];
}

export function sideText(uri: unknown): string {
  return host.provider.current?.provideTextDocumentContent(uri) ?? '';
}

export function pickLabel(label: string): void {
  host.window.showQuickPick.mockImplementation(async (items: { label: string }[]) =>
    items.find((item) => item.label === label),
  );
}

/** A clean editor and quiet notices before each test. */
export function resetHost(): void {
  vi.resetAllMocks();
  host.commands.clear();
  host.workspace.isTrusted = true;
  host.notice.value = undefined;
  host.notice.repository = undefined;
  host.window.showInformationMessage.mockResolvedValue(undefined);
  host.window.showWarningMessage.mockResolvedValue(undefined);
  host.window.showErrorMessage.mockResolvedValue(undefined);
}

export { host };
