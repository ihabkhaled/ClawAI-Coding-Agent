import { tmpdir } from 'node:os';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const host = vi.hoisted(() => {
  const state = {
    commands: new Map<string, () => Promise<void>>(),
    setting: {
      value: true as boolean | undefined,
      workspaceValue: undefined as boolean | undefined,
    },
    editor: {
      current: undefined as { selection: object; document: { getText: () => string } } | undefined,
    },
    executeCommand: vi.fn(),
    stat: vi.fn(),
    window: {
      showQuickPick: vi.fn(),
      showInputBox: vi.fn(),
      showInformationMessage: vi.fn(),
      showWarningMessage: vi.fn(),
      showErrorMessage: vi.fn(),
      withProgress: vi.fn(),
    },
    create: vi.fn(),
  };
  return state;
});

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...args: string[]) =>
      message.replace(/\{(\d)\}/gu, (_match, index: string) => args[Number(index)] ?? ''),
  },
  ProgressLocation: { Notification: 15 },
  commands: {
    registerCommand: (id: string, run: () => Promise<void>) => {
      host.commands.set(id, run);
      return { dispose: vi.fn() };
    },
    executeCommand: host.executeCommand,
  },
  window: {
    ...host.window,
    get activeTextEditor() {
      return host.editor.current;
    },
  },
  workspace: {
    fs: { stat: host.stat },
    getConfiguration: () => ({
      inspect: () => ({
        globalValue: host.setting.value,
        workspaceValue: host.setting.workspaceValue,
      }),
    }),
  },
  Uri: { joinPath: (_root: unknown, ...parts: string[]) => ({ fsPath: parts.join('/') }) },
}));
vi.mock('../../src/services/backend-file-creation', () => ({
  backendFileCreation: () => ({ create: host.create }),
}));

const { registerFileCreation } = await import('../../src/services/features/file-creation-feature');
const { fileCreationApprovalLines } = await import('../../src/services/file-creation-approval');
const { zeroRetentionPosture } = await import('../../src/core/zero-retention-posture');
const { ZERO_RETENTION_OFF } = await import('../../src/core/zero-retention.constants');

import type { FeatureHost } from '../../src/services/feature-host.types';

const pdf = Buffer.from('%PDF-1.7\n');

function setup({ trusted = true, beforeKind = 'missing' } = {}) {
  const parts = {
    preview: vi.fn(async (_transaction: unknown) => ({
      prepared: [{ before: { kind: beforeKind } }],
    })),
    apply: vi.fn(async () => ({
      status: 'applied',
      touched: [{ operation: 'artifact', rootKey: 'r', path: 'report.pdf' }],
    })),
    record: vi.fn(),
    listMessages: vi.fn(async () => [
      { role: 'ASSISTANT', content: 'older', createdAt: '2026-12-01T00:00:00Z' },
      { role: 'ASSISTANT', content: '# Newest', createdAt: '2026-12-02T00:00:00Z' },
      { role: 'USER', content: 'mine', createdAt: '2026-12-03T00:00:00Z' },
    ]),
  };
  registerFileCreation({
    backend: () => ({ listMessages: parts.listMessages }),
    chatView: { activeThreadId: () => 'thread-1' },
    workspaceScope: { selectedFolder: () => ({ uri: 'file:///one' }) },
    studio: {
      files: {
        isTrusted: () => trusted,
        uriFor: vi.fn(async (_root: string, file: string) => file),
        workspaceRootUri: () => 'file:///one',
        rootUri: () => ({ scheme: 'file', fsPath: tmpdir() }),
      },
      transactions: { preview: parts.preview, apply: parts.apply },
      stores: { artifacts: { record: parts.record } },
    },
  } as unknown as FeatureHost);
  return parts;
}

const run = async (): Promise<void> => host.commands.get('clawAI.createFileFromAnswer')?.();

beforeEach(() => {
  vi.resetAllMocks();
  host.commands.clear();
  host.setting.value = true;
  host.setting.workspaceValue = undefined;
  host.editor.current = undefined;
  host.stat.mockRejectedValue(Object.assign(new Error('gone'), { code: 'FileNotFound' }));
  host.create.mockResolvedValue(pdf);
  host.window.showQuickPick.mockImplementation(async (items: { format: string }[]) =>
    items.find((item) => item.format === 'pdf'),
  );
  host.window.showInputBox.mockResolvedValue('report.pdf');
  host.window.showInformationMessage.mockImplementation(
    async (_message: string, options?: { modal?: boolean }, button?: string) =>
      typeof options === 'object' ? button : undefined,
  );
  host.window.withProgress.mockImplementation(
    async (_options: unknown, task: (progress: unknown, token: unknown) => Promise<unknown>) =>
      task(
        { report: vi.fn() },
        {
          isCancellationRequested: false,
          onCancellationRequested: () => ({ dispose: vi.fn() }),
        },
      ),
  );
});

afterEach(() => {
  zeroRetentionPosture.set(ZERO_RETENTION_OFF);
});

describe('Create a file from this answer or selection', () => {
  it('uses the newest answer, asks once with everything on it, and writes through a transaction', async () => {
    const parts = setup();

    await run();

    expect(host.create.mock.calls[0]?.[0]).toEqual({ content: '# Newest', format: 'pdf' });
    const [question, options] = host.window.showInformationMessage.mock.calls[0] ?? [];
    expect(question).toBe('Create report.pdf?');
    expect(options.detail).toContain('Format: PDF');
    expect(options.detail).toContain('Folder: the workspace folder');
    expect(options.detail).toContain('Text to send: 8 bytes');
    expect(options.detail).toContain('keeps it in your file history');
    expect(parts.preview.mock.calls[0]?.[0]).toMatchObject({
      operations: [{ kind: 'artifact', path: 'report.pdf', mimeType: 'application/pdf' }],
    });
    expect(parts.apply).toHaveBeenCalledOnce();
    expect(parts.record).toHaveBeenCalledOnce();
  });

  it('prefers the selection and never asks the server for messages then', async () => {
    host.editor.current = { selection: {}, document: { getText: () => 'selected text' } };
    const parts = setup();
    await run();
    expect(host.create.mock.calls[0]?.[0]).toMatchObject({ content: 'selected text' });
    expect(parts.listMessages).not.toHaveBeenCalled();
  });

  it('suggests a free name and explains a bad one while it is typed', async () => {
    host.stat.mockResolvedValueOnce({ size: 1 });
    setup();
    await run();
    const options = host.window.showInputBox.mock.calls[0]?.[0] as {
      value: string;
      validateInput: (text: string) => string | undefined;
    };
    expect(options.value).toBe('clawai-document-2.pdf');
    expect(options.validateInput('report.pdf')).toBeUndefined();
    expect(options.validateInput('../report.pdf')).toContain('inside the workspace');
    expect(options.validateInput('report.docx')).toContain('different format');
  });

  it('sends nothing when the question is dismissed', async () => {
    host.window.showInformationMessage.mockResolvedValue(undefined);
    setup();
    await run();
    expect(host.create).not.toHaveBeenCalled();
  });

  it('works from the command with the setting off: the person picked the text and confirms the file', async () => {
    host.setting.value = undefined;
    host.setting.workspaceValue = true;
    const parts = setup();
    await run();
    expect(host.create).toHaveBeenCalledOnce();
    expect(parts.apply).toHaveBeenCalledOnce();
    expect(host.executeCommand).not.toHaveBeenCalledWith(
      'workbench.action.openSettings',
      expect.anything(),
    );
  });

  it('refuses an untrusted workspace and zero data retention', async () => {
    setup({ trusted: false });
    await run();
    expect(host.window.showWarningMessage.mock.calls[0]?.[0]).toContain('Trust this workspace');
    setup();
    zeroRetentionPosture.set({ active: true, source: 'organization' });
    await run();
    expect(host.window.showWarningMessage.mock.calls[1]?.[0]).toContain(
      'Zero data retention is on',
    );
    expect(host.create).not.toHaveBeenCalled();
  });

  it('keeps a file that already has the name, or that appeared meanwhile', async () => {
    const parts = setup({ beforeKind: 'file' });
    await run();
    expect(parts.apply).not.toHaveBeenCalled();
    expect(host.window.showWarningMessage.mock.calls[0]?.[0]).toContain('already exists');
  });

  it('says so when it is cancelled', async () => {
    host.window.withProgress.mockImplementation(
      async (_options: unknown, task: (progress: unknown, token: unknown) => Promise<unknown>) =>
        task(
          {},
          { isCancellationRequested: true, onCancellationRequested: () => ({ dispose: vi.fn() }) },
        ),
    );
    const parts = setup();
    host.create.mockImplementation(async (_request: unknown, signal: AbortSignal) => {
      signal.throwIfAborted();
      return pdf;
    });
    await run();
    expect(parts.apply).not.toHaveBeenCalled();
    expect(host.window.showInformationMessage.mock.calls.at(-1)?.[0]).toContain('was cancelled');
  });
});

describe('the approval card of the agent tool', () => {
  const lines = (args: Record<string, string>, operation = 'create') =>
    fileCreationApprovalLines({
      toolName: 'workspace.create-file',
      operation,
      arguments: args,
    }).join('\n');

  it('starts with the name, format, folder and size', () => {
    const card = lines({ path: 'docs/a', format: 'pdf', text: 'héllo' });
    expect(card).toContain('File: a.pdf');
    expect(card).toContain('Format: PDF');
    expect(card).toContain('Folder: docs');
    expect(card).toContain('Text to send: 6 bytes');
  });

  it('names the source file, and adds nothing for a call that will be refused', () => {
    expect(lines({ path: 'a.pdf', sourcePath: 'notes.md' })).toContain('read from notes.md');
    expect(lines({ path: '../a.pdf', text: 'x' })).toBe('');
    expect(lines({}, 'formats')).toBe('');
  });
});
