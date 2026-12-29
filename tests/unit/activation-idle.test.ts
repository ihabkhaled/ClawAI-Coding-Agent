import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const globalStoragePath = mkdtempSync(join(tmpdir(), 'clawai-idle-'));

const host = vi.hoisted(() => {
  const outputLines: string[] = [];
  const registeredCommands: string[] = [];
  const stub = (): unknown => {
    const target = function stubTarget(): undefined {
      return undefined;
    };
    const proxy: unknown = new Proxy(target, {
      get: (_t, key) => (key === 'then' || key === Symbol.toPrimitive ? undefined : proxy),
      apply: () => proxy,
      construct: () => proxy as object,
      set: () => true,
    });
    return proxy;
  };
  // Any member the test does not name is an inert stub, so a new registration
  // call in activate() does not break this test; a timer, socket or process
  // it starts is still caught by the spies below.
  const withStubs = <T extends object>(known: T): T =>
    new Proxy(known, {
      get: (target, key) => (key in target ? Reflect.get(target, key) : stub()),
    });
  const memento = {
    get: (_key: string, fallback?: unknown) => fallback,
    update: () => Promise.resolve(),
    keys: () => [] as string[],
    setKeysForSync: () => undefined,
  };
  const noopDisposable = { dispose: () => undefined };
  const settings: { globalPermissionMode?: string | undefined } = {};
  const configuration = {
    get: (_key: string, fallback?: unknown) => fallback,
    has: () => false,
    inspect: (key: string): unknown =>
      settings.globalPermissionMode !== undefined && key === 'permissionMode'
        ? { globalValue: settings.globalPermissionMode }
        : undefined,
    update: () => Promise.resolve(),
  };
  class Emitter {
    readonly event = (): { dispose(): void } => noopDisposable;
    fire(): void {
      return undefined;
    }
    dispose(): void {
      return undefined;
    }
  }
  class Disposable {
    constructor(private readonly callback: () => void = () => undefined) {}
    dispose(): void {
      this.callback();
    }
    static from(...items: { dispose(): void }[]): Disposable {
      return new Disposable(() => {
        for (const item of items) item.dispose();
      });
    }
  }
  const uri = (path: string) => ({
    fsPath: path,
    path,
    scheme: 'file',
    toString: () => path,
    with: () => uri(path),
  });
  const window = {
    showWarningMessage: vi.fn(() => Promise.resolve(undefined)),
    createOutputChannel: () => ({
      appendLine: (line: string) => outputLines.push(line),
      show: () => undefined,
      dispose: () => undefined,
    }),
    createStatusBarItem: () => stub(),
    createTerminal: () => {
      throw new Error('activate() must not open a terminal');
    },
    onDidChangeActiveTextEditor: () => noopDisposable,
    onDidChangeTextEditorSelection: () => noopDisposable,
    onDidChangeVisibleTextEditors: () => noopDisposable,
    onDidCloseTerminal: () => noopDisposable,
    onDidOpenTerminal: () => noopDisposable,
    terminals: [],
    registerWebviewViewProvider: () => noopDisposable,
    registerUriHandler: () => noopDisposable,
    registerTreeDataProvider: () => noopDisposable,
    createTreeView: () => stub(),
    showInformationMessage: () => Promise.resolve(undefined),
  };
  const workspace = {
    isTrusted: true,
    workspaceFolders: undefined,
    getConfiguration: () => configuration,
    asRelativePath: (path: string) => path,
    onDidChangeConfiguration: () => noopDisposable,
    onDidGrantWorkspaceTrust: () => noopDisposable,
    onDidChangeWorkspaceFolders: () => noopDisposable,
    onDidSaveTextDocument: () => noopDisposable,
    onDidChangeTextDocument: () => noopDisposable,
    createFileSystemWatcher: () => {
      throw new Error('activate() must not create a file system watcher');
    },
  };
  const commands = {
    registerCommand: (command: string) => {
      registeredCommands.push(command);
      return noopDisposable;
    },
    executeCommand: () => Promise.resolve(undefined),
  };
  const stubbed = [
    'TreeItem',
    'FileSystemError',
    'ConfigurationTarget',
    'ThemeIcon',
    'FileType',
    'RelativePattern',
    'Range',
    'TreeItemCollapsibleState',
    'Position',
    'tasks',
    'WorkspaceEdit',
    'ProgressLocation',
    'ViewColumn',
    'UIKind',
    'NotebookCellKind',
    'ExtensionMode',
    'DiagnosticSeverity',
    'languages',
    'extensions',
    'chat',
    'ThemeColor',
    'StatusBarAlignment',
    'MarkdownString',
    'FileChangeType',
    'ExtensionKind',
    'ShellExecution',
    'Task',
    'TaskScope',
    'Hover',
    'Diagnostic',
    'CodeActionKind',
    'comments',
  ];
  const members: Record<string, unknown> = {
    ...Object.fromEntries(stubbed.map((name) => [name, stub()])),
    EventEmitter: Emitter,
    Disposable,
    LogLevel: { Trace: 1, Debug: 2, Info: 3, Warning: 4, Error: 5, Off: 0 },
    Uri: {
      file: uri,
      parse: uri,
      from: ({ path }: { path: string }) => uri(path),
      joinPath: (base: { path: string }, ...parts: string[]) =>
        uri([base.path, ...parts].join('/')),
    },
    l10n: { t: (message: string) => message },
    env: withStubs({
      logLevel: 2,
      language: 'en',
      appName: 'Code',
      remoteName: undefined,
      machineId: 'm',
      sessionId: 's',
      onDidChangeTelemetryEnabled: () => noopDisposable,
    }),
    version: '1.100.0',
    window: withStubs(window),
    workspace: withStubs(workspace),
    commands: withStubs(commands),
  };
  const vscode = { ...members, default: members };
  return { vscode, memento, outputLines, registeredCommands, settings };
});

const processSpies = vi.hoisted(() => ({
  spawn: vi.fn(),
  createServer: vi.fn(),
  connect: vi.fn(),
}));

vi.mock('vscode', () => host.vscode);
vi.mock('node:child_process', async (importOriginal) => ({
  ...(await importOriginal<typeof ChildProcess>()),
  spawn: processSpies.spawn,
}));
vi.mock('node:net', async (importOriginal) => ({
  ...(await importOriginal<typeof Net>()),
  createServer: processSpies.createServer,
  connect: processSpies.connect,
}));
vi.mock('node:http', async (importOriginal) => ({
  ...(await importOriginal<typeof Http>()),
  createServer: processSpies.createServer,
}));

import { ExtensionState } from '../../src/core/extension-state';
import { activate } from '../../src/extension';

import type * as ChildProcess from 'node:child_process';
import type * as Http from 'node:http';
import type * as Net from 'node:net';
import type { Mock } from 'vitest';
import type * as vscode from 'vscode';

const opened: { dispose?(): unknown }[][] = [];

function fakeContext(): vscode.ExtensionContext {
  const subscriptions: { dispose(): unknown }[] = [];
  opened.push(subscriptions);
  return {
    subscriptions,
    extensionMode: 1,
    extension: { extensionKind: 1 },
    extensionUri: { fsPath: '/ext', path: '/ext', scheme: 'file' },
    extensionPath: '/ext',
    globalStorageUri: { fsPath: globalStoragePath, path: globalStoragePath, scheme: 'file' },
    globalState: host.memento,
    workspaceState: host.memento,
    secrets: {
      get: () => Promise.resolve(undefined),
      store: () => Promise.resolve(),
      delete: () => Promise.resolve(),
      onDidChange: () => ({ dispose: () => undefined }),
    },
  } as never;
}

/**
 * The only timers activation may arm, each waiting before it does anything:
 * the look at old browser evidence files after start-up, and the browser evidence
 * cleanup (6 h). A third one is a decision to make here, not a number to bump.
 */
const ARMED_AT_START_UP = 2;
const BEFORE_THE_FIRST_MS = 19_000;

describe('activate() while signed out', () => {
  const fetchSpy = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'],
    });
    vi.stubGlobal('fetch', fetchSpy);
    host.outputLines.length = 0;
  });

  afterEach(() => {
    // One activation at a time, as in the editor: a feature source has one owner.
    for (const item of opened.splice(0).flat()) item.dispose?.();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('starts no timer, socket, child process or network request', async () => {
    const context = fakeContext();

    activate(context);
    await vi.advanceTimersByTimeAsync(0);

    expect(vi.getTimerCount()).toBe(ARMED_AT_START_UP);
    // Armed is not running: nothing fires until the shortest wait is over.
    await vi.advanceTimersByTimeAsync(BEFORE_THE_FIRST_MS);
    expect(processSpies.spawn).not.toHaveBeenCalled();
    expect(processSpies.createServer).not.toHaveBeenCalled();
    expect(processSpies.connect).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(context.subscriptions.length).toBeGreaterThan(10);
  });

  it.each([
    ['BYPASS_PERMISSIONS', 1],
    ['ASK', 0],
  ])('with %s already in settings, shows %i Bypass warning at start-up', async (mode, warnings) => {
    host.settings.globalPermissionMode = mode;
    const warn = (
      (host.vscode as unknown as { window: unknown }).window as { showWarningMessage: Mock }
    ).showWarningMessage;
    warn.mockClear();

    activate(fakeContext());
    await vi.advanceTimersByTimeAsync(0);

    // Asked in a dialog in front of the person, not in a panel nobody has open.
    expect(warn).toHaveBeenCalledTimes(warnings);
    host.settings.globalPermissionMode = undefined;
  });

  it('registers every command the manifest advertises, exactly once', async () => {
    host.registeredCommands.length = 0;
    activate(fakeContext());
    await vi.advanceTimersByTimeAsync(0);
    const registered = [...host.registeredCommands];
    expect(host.outputLines.filter((line) => line.includes('failed to register'))).toEqual([]);
    const { contributes } = JSON.parse(readFileSync('package.json', 'utf8')) as {
      contributes: { commands: { command: string }[] };
    };
    const advertised = contributes.commands.map(({ command }) => command);

    expect(advertised.filter((command) => !registered.includes(command))).toEqual([]);
    expect(registered.filter((command, index) => registered.indexOf(command) !== index)).toEqual(
      [],
    );
  });

  it('connects the run-state shadow to its state and its output channel', async () => {
    const attach = vi.spyOn(ExtensionState.prototype, 'shadowRunState');
    activate(fakeContext());
    await vi.advanceTimersByTimeAsync(0);
    const attachedTo: readonly unknown[] = attach.mock.contexts;
    const [state] = attachedTo;
    if (!(state instanceof ExtensionState)) throw new Error('activate() attached no shadow');
    const completedBeforeAnyWork = ['run.created', 'run.completed'].map((type, sequence) => ({
      schemaVersion: '2.0',
      eventId: `event:activation:${String(sequence)}`,
      runId: 'runtime:activation-test',
      sequence,
      timestamp: '2026-11-29T10:00:00.000Z',
      type,
      visibility: 'user',
      sensitivity: 'sensitive-redacted',
      epochs: { account: 1, workspace: 1, target: 1, policy: 1 },
      payload: {},
    }));

    for (const event of completedBeforeAnyWork) state.applyRuntimeEvent(event);

    expect(host.outputLines.filter((line) => line.includes('run-state shadow'))).toHaveLength(1);
    attach.mockRestore();
  });

  it('records its own cost at debug level only', async () => {
    activate(fakeContext());
    await vi.advanceTimersByTimeAsync(0);

    const marks = host.outputLines.filter((line) => line.includes('DEBUG activate:'));
    expect(marks.length).toBeGreaterThanOrEqual(1);
    expect(marks[0]).toMatch(/synchronous part \d+\.\d ms/u);
  });

  it('leaves no timer behind after everything is disposed', async () => {
    const context = fakeContext();
    activate(context);
    await vi.advanceTimersByTimeAsync(0);

    for (const subscription of context.subscriptions) subscription.dispose();

    expect(vi.getTimerCount()).toBe(0);
  });
});
