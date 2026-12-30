import { beforeEach, describe, expect, it, vi } from 'vitest';

const editor = vi.hoisted(() => {
  class FileSystemError extends Error {
    constructor(readonly code: string) {
      super(code);
    }
  }
  return {
    FileSystemError,
    commands: new Map<string, (...args: unknown[]) => Promise<void>>(),
    trusted: true,
    info: vi.fn(async (..._args: unknown[]): Promise<string | undefined> => undefined),
    warning: vi.fn(async (..._args: unknown[]): Promise<string | undefined> => undefined),
    input: vi.fn(async (): Promise<string | undefined> => undefined),
    progress: vi.fn(),
    providers: [] as string[],
  };
});

vi.mock('vscode', () => ({
  EventEmitter: class {
    event = vi.fn();
    fire = vi.fn();
    dispose = vi.fn();
  },
  FileSystemError: editor.FileSystemError,
  FileType: { Directory: 2, File: 1 },
  ProgressLocation: { Notification: 15 },
  ThemeIcon: class {
    readonly id = 'icon';
  },
  TreeItem: class {
    readonly mock = true;
  },
  TreeItemCollapsibleState: { None: 0, Expanded: 2 },
  Uri: { joinPath: (base: unknown) => base },
  l10n: {
    t: (message: string, ...values: unknown[]) =>
      message.replaceAll(/\{(\d+)\}/gu, (_all, index: string) => String(values[Number(index)])),
  },
  commands: {
    registerCommand: (id: string, run: (...args: unknown[]) => Promise<void>) => {
      editor.commands.set(id, run);
      return { dispose: vi.fn() };
    },
  },
  window: {
    registerTreeDataProvider: (id: string) => {
      editor.providers.push(id);
      return { dispose: vi.fn() };
    },
    showErrorMessage: vi.fn(async () => undefined),
    showInformationMessage: editor.info,
    showInputBox: editor.input,
    showWarningMessage: editor.warning,
    withProgress: async (
      _options: unknown,
      task: (progress: unknown, token: unknown) => Promise<unknown>,
    ) => task({}, { onCancellationRequested: () => ({ dispose: vi.fn() }) }),
  },
  workspace: {
    get isTrusted() {
      return editor.trusted;
    },
    fs: {
      readDirectory: vi.fn(async () => {
        throw new editor.FileSystemError('FileNotFound');
      }),
    },
  },
}));

const { registerSpecifications } =
  await import('../../src/services/features/specifications-feature');

import type { FeatureHost } from '../../src/services/feature-host.types';

function register(selectedFolderKey: string | undefined) {
  const host = {
    context: { workspaceState: { get: () => undefined, update: async () => undefined } },
    workspaceScope: { snapshot: () => ({ selectedFolderKey }) },
    studio: { files: { workspaceRootUri: () => ({ fsPath: '/work' }) } },
    configuration: { read: () => ({ agentMode: 'AUTO', permissionMode: 'ASK' }) },
    coordinator: { sessionControls: {} },
    chatView: {},
  };
  return registerSpecifications(host as unknown as FeatureHost);
}

function run(id: string, ...args: unknown[]): Promise<void> {
  const command = editor.commands.get(id);
  if (command === undefined) throw new Error(`${id} is not registered`);
  return command(...args);
}

describe('the specifications feature', () => {
  beforeEach(() => {
    editor.commands.clear();
    editor.providers.length = 0;
    editor.trusted = true;
    editor.info.mockClear();
    editor.warning.mockClear();
    editor.input.mockReset();
  });

  it('adds the Specs view and every command', () => {
    const disposables = register('folder');
    expect(editor.providers).toEqual(['clawAI.specs']);
    expect([...editor.commands.keys()].sort()).toEqual([
      'clawAI.approveSpecStep',
      'clawAI.confirmSpecTask',
      'clawAI.newSpec',
      'clawAI.newSpecFromIssue',
      'clawAI.nextSpecStep',
      'clawAI.openSpecFile',
      'clawAI.refreshSpecs',
      'clawAI.reviseSpecStep',
      'clawAI.runAllSpecTasks',
      'clawAI.runSpecTask',
    ]);
    expect(disposables.length).toBe(12);
  });

  it('refuses every command in an untrusted workspace and asks nothing', async () => {
    register('folder');
    editor.trusted = false;
    await run('clawAI.newSpec');
    await run('clawAI.runAllSpecTasks', { key: { folderKey: 'f', name: 'x' }, target: {} });
    expect(editor.input).not.toHaveBeenCalled();
    expect(editor.info).toHaveBeenCalledTimes(2);
    expect(editor.info.mock.calls[0]?.[0]).toBe('Specs need a trusted workspace.');
  });

  it('does nothing when the idea box is closed', async () => {
    register('folder');
    editor.input.mockResolvedValue(undefined);
    await run('clawAI.newSpec');
    expect(editor.info).not.toHaveBeenCalled();
    expect(editor.warning).not.toHaveBeenCalled();
  });

  it('says a folder is needed when a spec is started without one', async () => {
    register(undefined);
    editor.input.mockResolvedValue('dark mode');
    await run('clawAI.newSpec');
    expect(editor.info.mock.calls[0]?.[0]).toBe('Open a workspace before running ClawAI.');
  });

  it('tells the user there is no spec yet instead of failing', async () => {
    register('folder');
    await run('clawAI.nextSpecStep');
    expect(editor.info.mock.calls[0]?.[0]).toBe('There is no spec yet. Start one with "New spec".');
  });

  it('ignores a command argument that is not a row of the Specs view', async () => {
    register('folder');
    await run('clawAI.confirmSpecTask', { key: 'nope' });
    await run('clawAI.openSpecFile', 'nope');
    expect(editor.warning).not.toHaveBeenCalled();
  });
});
