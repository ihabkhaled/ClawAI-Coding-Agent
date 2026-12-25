import { beforeEach, describe, expect, it, vi } from 'vitest';

const editor = vi.hoisted(() => ({
  commands: new Map<string, () => Promise<void>>(),
  item: { text: '', tooltip: '', command: '', show: vi.fn(), hide: vi.fn(), dispose: vi.fn() },
  executeCommand: vi.fn(),
  configListeners: [] as (() => void)[],
  service: {
    runId: undefined as string | undefined,
    stop: vi.fn(async (_reason: string) => undefined),
    refresh: vi.fn(),
    onState: undefined as ((state: string) => void) | undefined,
  },
}));

vi.mock('vscode', () => ({
  Disposable: class {
    constructor(readonly dispose: () => void) {}
  },
  StatusBarAlignment: { Left: 1 },
  ThemeColor: class {
    constructor(readonly id: string) {}
  },
  l10n: { t: (message: string) => message },
  commands: {
    executeCommand: editor.executeCommand,
    registerCommand: (id: string, run: () => Promise<void>) => {
      editor.commands.set(id, run);
      return { dispose: () => undefined };
    },
  },
  window: { createStatusBarItem: () => editor.item },
  workspace: {
    isTrusted: true,
    onDidChangeConfiguration: (listener: () => void) => {
      editor.configListeners.push(listener);
      return { dispose: () => undefined };
    },
  },
}));

vi.mock('../../src/services/desktop-screen-service', () => ({
  DesktopScreenService: class {
    constructor(dependencies: { onState: (state: string) => void }) {
      editor.service.onState = dependencies.onState;
    }
    get runId() {
      return editor.service.runId;
    }
    stop = editor.service.stop;
    refresh = editor.service.refresh;
  },
}));
vi.mock('../../src/services/desktop-containers', () => ({ desktopContainers: () => ({}) }));
vi.mock('../../src/services/desktop-screen-dialogs', () => ({ desktopApprovals: () => ({}) }));
vi.mock('../../src/services/desktop-screen-registry', () => ({
  attachDesktopScreen: () => vi.fn(),
}));
vi.mock('../../src/services/feature-settings', () => ({
  userSetting: (_key: string, _schema: unknown, fallback: unknown) => fallback,
}));

import { registerDesktopScreen } from '../../src/services/features/desktop-screen-feature';

function start(runs: Record<string, { status: string }> = {}) {
  const cancel = vi.fn(async () => undefined);
  const listeners: (() => void)[] = [];
  const disposables = registerDesktopScreen({
    coordinator: { cancel },
    state: {
      snapshot: { runtime: { runs }, organizationPolicy: undefined, models: [], user: undefined },
      subscribe: (listener: () => void) => {
        listeners.push(listener);
        return () => undefined;
      },
    },
    configuration: { read: () => ({ agentMode: 'AGENT', permissionMode: 'ASK', backendUrl: '' }) },
    workspaceScope: { snapshot: () => ({ selectedFolderKey: 'w' }) },
    studio: { files: {}, epochs: {} },
    context: { extensionUri: { fsPath: '.' } },
    logger: { info: vi.fn(), warn: vi.fn() },
    chatView: { postNotice: vi.fn() },
    backend: () => ({}),
  } as never);
  return { cancel, listeners, disposables };
}

const stop = async (): Promise<void> => editor.commands.get('clawAI.stopDesktopControl')?.();

beforeEach(() => {
  editor.commands.clear();
  editor.service.runId = undefined;
  editor.service.stop.mockClear();
  editor.service.refresh.mockClear();
  editor.item.show.mockClear();
  editor.item.hide.mockClear();
  editor.executeCommand.mockClear();
});

describe("command 'clawAI.stopDesktopControl'", () => {
  it('does nothing when no desktop session is running', async () => {
    const { cancel } = start();
    await stop();
    expect(editor.service.stop).not.toHaveBeenCalled();
    expect(cancel).not.toHaveBeenCalled();
  });

  it('ends the session as a user stop and cancels the run when one is live', async () => {
    const { cancel } = start();
    editor.service.runId = 'run-1';
    await stop();
    expect(editor.service.stop).toHaveBeenCalledWith('user');
    expect(cancel).toHaveBeenCalledOnce();
  });

  it('is safe to press twice: the second press after the end does nothing', async () => {
    const { cancel } = start();
    editor.service.runId = 'run-1';
    await stop();
    editor.service.runId = undefined;
    await stop();
    expect(editor.service.stop).toHaveBeenCalledTimes(1);
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('is wired to the red status bar item that shows while control is live', () => {
    start();
    expect(editor.item.command).toBe('clawAI.stopDesktopControl');
    editor.service.onState?.('live');
    expect(editor.item.show).toHaveBeenCalledOnce();
    expect(editor.executeCommand).toHaveBeenCalledWith(
      'setContext',
      'clawAI.desktopControlLive',
      true,
    );
    editor.service.onState?.('ended');
    expect(editor.item.hide).toHaveBeenCalledOnce();
    expect(editor.executeCommand).toHaveBeenLastCalledWith(
      'setContext',
      'clawAI.desktopControlLive',
      false,
    );
  });

  it('shows it is stopped at once, while the container is still being removed', () => {
    start();
    editor.service.onState?.('live');
    editor.service.onState?.('ending');
    expect(editor.item.hide).toHaveBeenCalledOnce();
    expect(editor.executeCommand).toHaveBeenLastCalledWith(
      'setContext',
      'clawAI.desktopControlLive',
      false,
    );
  });

  it('stops the session on its own when its run is no longer running', () => {
    editor.service.runId = 'run-1';
    const { listeners } = start({ 'run-1': { status: 'completed' } });
    for (const listener of listeners) listener();
    expect(editor.service.stop).toHaveBeenCalledWith('run-ended');
  });

  it('only refreshes while the run is still running', () => {
    editor.service.runId = 'run-1';
    const { listeners } = start({ 'run-1': { status: 'running' } });
    for (const listener of listeners) listener();
    expect(editor.service.stop).not.toHaveBeenCalled();
    expect(editor.service.refresh).toHaveBeenCalledOnce();
  });

  it('stops with the reason shutdown when the extension is disposed', () => {
    const { disposables } = start();
    for (const disposable of disposables) disposable.dispose();
    expect(editor.service.stop).toHaveBeenCalledWith('shutdown');
  });
});
