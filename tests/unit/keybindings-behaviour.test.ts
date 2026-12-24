import { readFileSync } from 'node:fs';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mock = vi.hoisted(() => ({
  handlers: new Map<string, (...args: unknown[]) => unknown>(),
  information: vi.fn(async (_message: string) => undefined),
  inputBox: vi.fn(async (_options?: unknown): Promise<string | undefined> => undefined),
  quickPick: vi.fn(
    async (_items: unknown, _options?: unknown): Promise<Record<string, unknown> | undefined> =>
      undefined,
  ),
  service: {
    runId: undefined as string | undefined,
    stop: vi.fn(async (_reason: string) => undefined),
    refresh: vi.fn(),
  },
}));

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...args: unknown[]) =>
      message.replace(/\{(\d+)\}/gu, (_, index: string) => String(args[Number(index)])),
  },
  Disposable: class {
    constructor(readonly dispose: () => void) {}
  },
  StatusBarAlignment: { Left: 1 },
  ThemeColor: class {
    constructor(readonly id: string) {}
  },
  commands: {
    registerCommand: (id: string, handler: (...args: unknown[]) => unknown) => {
      mock.handlers.set(id, handler);
      return { dispose: vi.fn() };
    },
    executeCommand: vi.fn(async () => undefined),
  },
  window: {
    showInformationMessage: mock.information,
    showInputBox: mock.inputBox,
    showQuickPick: mock.quickPick,
    createStatusBarItem: () => ({ show: vi.fn(), hide: vi.fn(), dispose: vi.fn() }),
  },
  workspace: { isTrusted: true, onDidChangeConfiguration: () => ({ dispose: vi.fn() }) },
}));
vi.mock('../../src/services/desktop-screen-service', () => ({
  DesktopScreenService: class {
    get runId() {
      return mock.service.runId;
    }
    stop = mock.service.stop;
    refresh = mock.service.refresh;
  },
}));
vi.mock('../../src/services/desktop-screen-registry', () => ({
  attachDesktopScreen: () => vi.fn(),
}));
vi.mock('../../src/services/desktop-containers', () => ({ desktopContainers: () => ({}) }));
vi.mock('../../src/services/desktop-screen-dialogs', () => ({ desktopApprovals: () => ({}) }));
vi.mock('../../src/services/attachment-upload-service', () => ({
  AttachmentUploadService: vi.fn(),
}));
vi.mock('../../src/services/feature-settings', () => ({ userSetting: () => false }));

import { ExtensionState } from '../../src/core/extension-state';
import { createRuntimeSnapshot } from '../../src/core/runtime/runtime-event-reducer';
import { coordinatorCommands } from '../../src/services/agent-coordinator-commands';
import { registerDesktopScreen } from '../../src/services/features/desktop-screen-feature';
import { registerCoreCommands } from '../../src/services/register-core-commands';
import { registerReopenClosedChatCommand } from '../../src/services/register-reopen-closed-chat-command';

import type { ExtensionSnapshot } from '../../src/core/extension-state';

interface Binding {
  command: string;
  key: string;
  mac?: string;
  when?: string;
}
const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as {
  contributes: { keybindings: Binding[] };
};
const bindings = manifest.contributes.keybindings;

const snapshot = (patch: Partial<ExtensionSnapshot> = {}): ExtensionSnapshot =>
  ({
    viewDensity: 'full',
    routingMode: 'AUTO',
    selectedModel: '',
    models: [
      { key: 'gpt-x', displayName: 'GPT X' },
      { key: 'sonnet', displayName: 'Sonnet' },
    ],
    runtime: createRuntimeSnapshot(),
    ...patch,
  }) as unknown as ExtensionSnapshot;

/** The real command table, wired to the real command bodies over fake collaborators. */
function wire(state: ExtensionState, extra: Record<string, unknown> = {}) {
  const configuration = {
    read: vi.fn(() => ({ routingMode: 'MANUAL_MODEL', selectedModel: 'sonnet' })),
    selectManual: vi.fn(async (_key: string) => undefined),
    selectRoutingMode: vi.fn(async (_mode: string) => undefined),
  };
  const parts = {
    state: () => state,
    configuration: () => configuration,
    safeEdits: () => ({ undoLast: vi.fn(async () => true) }),
    undoDepth: () => 0,
    view: () => null,
    sessionControls: () => ({
      selectViewDensity: vi.fn(async (density: 'full' | 'focus') => {
        state.update({ viewDensity: density });
      }),
    }),
    journals: () => ({
      search: vi.fn(async () => []),
      safeExport: vi.fn(),
    }),
    ...extra,
  };
  const commands = coordinatorCommands(parts as never);
  mock.handlers.clear();
  registerCoreCommands(
    { subscriptions: [] } as never,
    { commands, cancel: vi.fn() } as never,
    { show: vi.fn() } as never,
    {} as never,
  );
  return { configuration, parts };
}

beforeEach(() => {
  mock.handlers.clear();
  vi.clearAllMocks();
  mock.service.runId = undefined;
});

describe('ctrl+alt+z undoes the last edit', () => {
  it('asks the edit service to undo and tells the chat how many steps remain', async () => {
    const undoLast = vi.fn(async () => true);
    const postNotice = vi.fn(async (_text: string) => undefined);
    wire(new ExtensionState(snapshot()), {
      safeEdits: () => ({ undoLast }),
      undoDepth: () => 2,
      view: () => ({ postNotice }),
    });
    await mock.handlers.get('clawAI.undoLastEdit')?.();
    expect(undoLast).toHaveBeenCalledTimes(1);
    expect(postNotice).toHaveBeenCalledWith(
      'ClawAI changes were undone. 2 earlier changes can still be undone.',
    );
  });

  it('says nothing earlier is left at depth zero, and stays silent when there was nothing to undo', async () => {
    const postNotice = vi.fn(async (_text: string) => undefined);
    const undoLast = vi.fn(async () => true);
    wire(new ExtensionState(snapshot()), {
      safeEdits: () => ({ undoLast }),
      view: () => ({ postNotice }),
    });
    await mock.handlers.get('clawAI.undoLastEdit')?.();
    expect(postNotice).toHaveBeenCalledWith(
      'ClawAI changes were undone. There is nothing earlier to undo.',
    );
    postNotice.mockClear();
    undoLast.mockResolvedValueOnce(false);
    await mock.handlers.get('clawAI.undoLastEdit')?.();
    expect(postNotice).not.toHaveBeenCalled();
  });
});

describe('ctrl+alt+f toggles the focus view', () => {
  it('flips between full and focus each time it is pressed', async () => {
    const state = new ExtensionState(snapshot());
    wire(state);
    await mock.handlers.get('clawAI.toggleFocusView')?.();
    expect(state.snapshot.viewDensity).toBe('focus');
    await mock.handlers.get('clawAI.toggleFocusView')?.();
    expect(state.snapshot.viewDensity).toBe('full');
  });
});

describe('ctrl+alt+t reopens the last closed chat', () => {
  it('reopens through the chat view and shows no message when one came back', async () => {
    const reopenClosedSession = vi.fn(async () => 'session-9');
    registerReopenClosedChatCommand({ reopenClosedSession });
    await mock.handlers.get('clawAI.reopenClosedChat')?.();
    expect(reopenClosedSession).toHaveBeenCalledTimes(1);
    expect(mock.information).not.toHaveBeenCalled();
  });

  it('tells the user when no chat was closed recently', async () => {
    registerReopenClosedChatCommand({ reopenClosedSession: async () => undefined });
    await mock.handlers.get('clawAI.reopenClosedChat')?.();
    expect(mock.information).toHaveBeenCalledWith('No recently closed ClawAI chat to reopen.');
  });
});

describe('ctrl+alt+m selects a model', () => {
  it('opens the picker with AUTO first, then the catalog, and applies the pick', async () => {
    const { configuration } = wire(new ExtensionState(snapshot()));
    mock.quickPick.mockImplementationOnce(async (items) => (items as { modelKey: string }[])[2]);
    await mock.handlers.get('clawAI.selectModel')?.();
    const offered = mock.quickPick.mock.calls[0]?.[0] as { modelKey: string }[];
    expect(offered.map((item) => item.modelKey)).toEqual(['AUTO', 'gpt-x', 'sonnet']);
    expect(configuration.selectManual).toHaveBeenCalledWith('sonnet');
  });

  it('changes nothing when the picker is dismissed', async () => {
    const { configuration } = wire(new ExtensionState(snapshot()));
    await mock.handlers.get('clawAI.selectModel')?.();
    expect(configuration.selectManual).not.toHaveBeenCalled();
    expect(configuration.selectRoutingMode).not.toHaveBeenCalled();
  });

  it('refuses a model the catalog does not have', async () => {
    wire(new ExtensionState(snapshot()));
    await expect(mock.handlers.get('clawAI.selectModel')?.('ghost')).rejects.toThrow(
      'The selected model is not available.',
    );
  });
});

describe('ctrl+alt+h searches run history', () => {
  it('asks for a query, narrows by outcome and reports when nothing matched', async () => {
    const search = vi.fn(async (_query: unknown) => []);
    wire(new ExtensionState(snapshot()), { journals: () => ({ search }) });
    mock.inputBox.mockResolvedValueOnce('login');
    mock.quickPick.mockImplementationOnce(async (items) => (items as unknown[])[1] as never);
    await mock.handlers.get('clawAI.searchRunHistory')?.();
    expect(mock.inputBox).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledWith({ query: 'login', lifecycle: 'completed' });
    expect(mock.information).toHaveBeenCalledWith('No runs matched.');
  });

  it('does not search when the query box is dismissed', async () => {
    const search = vi.fn(async () => []);
    wire(new ExtensionState(snapshot()), { journals: () => ({ search }) });
    await mock.handlers.get('clawAI.searchRunHistory')?.();
    expect(search).not.toHaveBeenCalled();
  });
});

describe('ctrl+alt+shift+escape stops desktop control', () => {
  function register() {
    const cancel = vi.fn(async () => undefined);
    registerDesktopScreen({
      state: new ExtensionState(snapshot()),
      coordinator: { cancel },
      configuration: { read: () => ({}) },
      workspaceScope: { snapshot: () => ({}) },
      studio: {},
      context: { extensionUri: { fsPath: '/x' } },
    } as never);
    return cancel;
  }

  it('stops the live session and cancels the run it was driving', async () => {
    const cancel = register();
    mock.service.runId = 'run-1';
    await mock.handlers.get('clawAI.stopDesktopControl')?.();
    expect(mock.service.stop).toHaveBeenCalledWith('user');
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('does nothing when no desktop session is live', async () => {
    const cancel = register();
    await mock.handlers.get('clawAI.stopDesktopControl')?.();
    expect(mock.service.stop).not.toHaveBeenCalled();
    expect(cancel).not.toHaveBeenCalled();
  });
});

describe('contributed keybindings for the six shortcuts', () => {
  const expected: [string, string, string][] = [
    ['ctrl+alt+z', 'clawAI.undoLastEdit', 'cmd+alt+z'],
    ['ctrl+alt+f', 'clawAI.toggleFocusView', 'cmd+alt+f'],
    ['ctrl+alt+t', 'clawAI.reopenClosedChat', 'cmd+alt+t'],
    ['ctrl+alt+m', 'clawAI.selectModel', 'cmd+alt+m'],
    ['ctrl+alt+h', 'clawAI.searchRunHistory', 'cmd+alt+h'],
    ['ctrl+alt+shift+escape', 'clawAI.stopDesktopControl', 'cmd+alt+shift+escape'],
  ];

  it.each(expected)('%s runs %s (mac %s)', (key, command, mac) => {
    const found = bindings.filter((binding) => binding.key === key);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ command, mac });
    if (found[0]?.when !== undefined) expect(found[0].when.trim()).not.toBe('');
  });

  it('keeps the stop key usable without editor focus, gated on a live session only', () => {
    const stop = bindings.find((binding) => binding.command === 'clawAI.stopDesktopControl');
    expect(stop?.when).toBe('clawAI.desktopControlLive');
    expect(stop?.when).not.toContain('editorTextFocus');
  });

  it('never gives two bindings the same key under the same when clause', () => {
    const seen = bindings.map((binding) => `${binding.key}|${binding.when ?? ''}`);
    expect(new Set(seen).size).toBe(seen.length);
  });
});
