import { beforeEach, describe, expect, it, vi } from 'vitest';

const editor = vi.hoisted(() => ({
  settings: new Map<string, unknown>(),
  commands: new Map<string, () => Promise<void>>(),
  trusted: true,
  showQuickPick: vi.fn(),
  showWarningMessage: vi.fn(),
  showInformationMessage: vi.fn(),
  executeCommand: vi.fn(),
}));

vi.mock('vscode', () => ({
  ConfigurationTarget: { Global: 1 },
  Disposable: class {
    constructor(readonly dispose: () => void) {}
  },
  FileType: { File: 1 },
  Uri: {
    joinPath: (base: { path: string }, ...parts: string[]) => [base.path, ...parts].join('/'),
  },
  commands: {
    executeCommand: editor.executeCommand,
    registerCommand: (name: string, run: () => Promise<void>) => {
      editor.commands.set(name, run);
      return { dispose: () => undefined };
    },
  },
  l10n: {
    t: (message: string, ...values: string[]) =>
      message.replaceAll(/\{(\d+)\}/gu, (_match, index: string) => values[Number(index)] ?? ''),
  },
  window: {
    showQuickPick: editor.showQuickPick,
    showWarningMessage: editor.showWarningMessage,
    showInformationMessage: editor.showInformationMessage,
  },
  workspace: {
    get isTrusted() {
      return editor.trusted;
    },
    fs: { stat: async () => ({ type: 1, size: 1 }), readFile: async () => new Uint8Array() },
    getConfiguration: () => ({
      inspect: (key: string) => ({ globalValue: editor.settings.get(key) }),
      update: async (key: string, value: unknown) => {
        editor.settings.set(key, value);
      },
    }),
  },
}));

import { registerModelTeam } from '../../src/services/features/model-team-feature';

const models = ['P0:main', 'P1:one', 'P2:two', 'P3:three'].map((key) => ({
  id: key,
  key,
  provider: key.slice(0, 2),
  model: key.slice(3),
  displayName: key.slice(3),
  isLocal: false,
  source: 'connector',
  supportsStreaming: true,
  supportsTools: true,
  supportsVision: false,
  supportsStructuredOutput: false,
  contextTokens: 100_000,
}));

function memento() {
  const values = new Map<string, unknown>();
  return {
    get: (key: string) => values.get(key),
    update: async (key: string, value: unknown) => {
      values.set(key, value);
    },
    keys: () => [...values.keys()],
  };
}

function register(snapshot: Record<string, unknown> = {}, account = 'user-1') {
  const globalState = memento();
  registerModelTeam({
    context: { globalState, workspaceState: memento() },
    state: {
      snapshot: {
        connected: true,
        user: { id: account },
        models,
        routingMode: 'MANUAL_MODEL',
        selectedModel: 'P0:main',
        ...snapshot,
      },
      subscribe: () => () => undefined,
    },
    logger: { warn: vi.fn(), error: vi.fn() },
    configuration: { read: () => ({ exclude: [] }) },
    chatView: { extras: { on: () => ({ dispose: () => undefined }) } },
  } as never);
  return { globalState };
}

const setUp = async (): Promise<void> => editor.commands.get('clawAI.modelTeam.setUp')?.();
const warnings = (): string[] => editor.showWarningMessage.mock.calls.map(([m]) => String(m));

interface Pick {
  readonly label: string;
}

function choose(...names: string[]): void {
  editor.showQuickPick.mockImplementation(async (items: readonly Pick[]) =>
    items.filter((item) => names.includes(item.label)),
  );
}

beforeEach(() => {
  editor.settings.clear();
  editor.commands.clear();
  editor.trusted = true;
  for (const mock of [
    editor.showQuickPick,
    editor.showWarningMessage,
    editor.showInformationMessage,
    editor.executeCommand,
  ]) {
    mock.mockReset();
  }
  editor.showWarningMessage.mockImplementation(
    async (_message: string, _options: unknown, first: unknown) => first,
  );
});

describe("command 'clawAI.modelTeam.setUp'", () => {
  it('warns and asks nothing when signed out', async () => {
    register({ connected: false });
    await setUp();
    expect(warnings()).toEqual([
      'The model team needs a signed-in account and a trusted workspace.',
    ]);
    expect(editor.showQuickPick).not.toHaveBeenCalled();
    expect(editor.settings.size).toBe(0);
  });

  it('warns and asks nothing in an untrusted workspace', async () => {
    register();
    editor.trusted = false;
    await setUp();
    expect(warnings()).toHaveLength(1);
    expect(editor.showQuickPick).not.toHaveBeenCalled();
  });

  it('offers every model except the primary, with the primary left out', async () => {
    register();
    editor.showQuickPick.mockResolvedValue(undefined);
    await setUp();
    const items = editor.showQuickPick.mock.calls[0]?.[0] as Pick[];
    expect(items.map((item) => item.label).sort()).toEqual(['one', 'three', 'two']);
    expect(editor.showQuickPick.mock.calls[0]?.[1]).toMatchObject({ canPickMany: true });
  });

  it('changes nothing when the picker is closed', async () => {
    register();
    editor.showQuickPick.mockResolvedValue(undefined);
    await setUp();
    expect(editor.showWarningMessage).not.toHaveBeenCalled();
    expect(editor.settings.size).toBe(0);
  });

  it('turns the team off when nobody is chosen', async () => {
    register();
    choose();
    await setUp();
    expect(editor.settings.get('modelTeam.enabled')).toBe(false);
    expect(editor.settings.has('modelTeam.helpers')).toBe(false);
    expect(editor.showInformationMessage).toHaveBeenCalledWith('The model team is off.');
  });

  it('rejects more than two helpers and saves nothing', async () => {
    register();
    choose('one', 'two', 'three');
    await setUp();
    expect(warnings()).toEqual(['Choose up to 2 helper models']);
    expect(editor.settings.size).toBe(0);
  });

  it('states the cost, asks consent per provider, then saves helpers and switches on', async () => {
    const { globalState } = register();
    choose('one', 'two');
    await setUp();
    const cost = editor.showWarningMessage.mock.calls.find(
      ([message]) => message === 'Turn on the model team?',
    );
    expect(cost?.[1]).toMatchObject({ modal: true });
    expect((cost?.[1] as { detail: string }).detail).toContain('one (');
    expect(warnings().filter((m) => m.startsWith('Send code changes to'))).toEqual([
      'Send code changes to P1?',
      'Send code changes to P2?',
    ]);
    expect(editor.settings.get('modelTeam.helpers')).toEqual(['P1:one', 'P2:two']);
    expect(editor.settings.get('modelTeam.enabled')).toBe(true);
    expect(globalState.get('clawAI.modelTeam.consent.v1')).toEqual({ 'user-1': ['P1', 'P2'] });
    expect(editor.showInformationMessage).toHaveBeenCalledWith('The model team is on.');
  });

  it('does not ask again for a provider already allowed', async () => {
    register();
    choose('one');
    await setUp();
    editor.showWarningMessage.mockClear();
    await setUp();
    expect(warnings().filter((m) => m.startsWith('Send code changes to'))).toEqual([]);
  });

  it('Change limits opens the settings and switches nothing on', async () => {
    register();
    choose('one');
    editor.showWarningMessage.mockImplementation(
      async (_m: string, _o: unknown, _first: unknown, second: unknown) => second,
    );
    await setUp();
    expect(editor.executeCommand).toHaveBeenCalledWith(
      'workbench.action.openSettings',
      'clawAI.modelTeam',
    );
    expect(editor.settings.size).toBe(0);
  });

  it('stays off when the cost question is closed', async () => {
    register();
    choose('one');
    editor.showWarningMessage.mockResolvedValue(undefined);
    await setUp();
    expect(editor.settings.size).toBe(0);
    expect(editor.showInformationMessage).not.toHaveBeenCalled();
  });

  it('stays off when a provider consent is refused', async () => {
    register();
    choose('one', 'two');
    editor.showWarningMessage.mockImplementation(
      async (message: string, _o: unknown, first: unknown) =>
        message.startsWith('Send code changes') ? undefined : first,
    );
    await setUp();
    expect(editor.settings.size).toBe(0);
  });

  it('uses the router (no primary) so every model is a candidate in AUTO mode', async () => {
    register({ routingMode: 'AUTO' });
    editor.showQuickPick.mockResolvedValue(undefined);
    await setUp();
    expect((editor.showQuickPick.mock.calls[0]?.[0] as Pick[]).length).toBe(4);
  });

  it('warns when no other model exists', async () => {
    register({ models: [models[0]] });
    await setUp();
    expect(warnings()).toEqual(['No other model is available to help.']);
    expect(editor.showQuickPick).not.toHaveBeenCalled();
  });
});
