import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { FeatureHost } from '../../src/services/feature-host.types';

const editor = vi.hoisted(() => ({
  settings: new Map<string, unknown>(),
  commands: new Map<string, () => unknown>(),
  trusted: { value: true },
  status: { text: '', tooltip: '', show: vi.fn(), dispose: vi.fn() },
  registerProvider: vi.fn(),
  information: vi.fn(),
  quickPick: vi.fn(),
  executeCommand: vi.fn(),
}));

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...values: string[]) =>
      message.replace(/\{(\d+)\}/gu, (_m, index: string) => values[Number(index)] ?? ''),
  },
  InlineCompletionItem: class {
    readonly kind = 'item';
  },
  Range: class {
    readonly kind = 'range';
  },
  StatusBarAlignment: { Right: 2 },
  languages: { registerInlineCompletionItemProvider: editor.registerProvider },
  commands: {
    executeCommand: editor.executeCommand,
    registerCommand: (id: string, handler: () => unknown) => {
      editor.commands.set(id, handler);
      return { dispose: () => undefined };
    },
  },
  window: {
    createStatusBarItem: () => editor.status,
    showInformationMessage: editor.information,
    showWarningMessage: vi.fn(),
    showQuickPick: editor.quickPick,
  },
  workspace: {
    get isTrusted() {
      return editor.trusted.value;
    },
    getConfiguration: () => ({
      inspect: (key: string) => ({ globalValue: editor.settings.get(key) }),
    }),
    onDidChangeConfiguration: () => ({ dispose: () => undefined }),
    onDidGrantWorkspaceTrust: () => ({ dispose: () => undefined }),
  },
}));
vi.mock('../../src/services/inline-completion-file-guard', () => ({ mayCompleteFile: vi.fn() }));

const { registerInlineCompletion } =
  await import('../../src/services/features/inline-completion-feature');
const { zeroRetentionPosture } = await import('../../src/core/zero-retention-posture');

const fast = { key: 'P:fast', displayName: 'Fast', isLocal: false };
const local = { key: 'L:local', displayName: 'Local', isLocal: true };
const locked = { key: 'P:locked', displayName: 'Locked', isLocal: false, allowed: false };
const MODEL_KEY = 'clawAI.inlineCompletion.modelKey';

function start(snapshot: Record<string, unknown> = {}, stored?: string) {
  const memory = new Map<string, unknown>();
  if (stored !== undefined) memory.set(MODEL_KEY, stored);
  const state = {
    connected: true,
    routingMode: 'AUTO',
    models: [fast, local, locked],
    ...snapshot,
  };
  registerInlineCompletion({
    state: { snapshot: state },
    models: { ask: vi.fn() },
    logger: { warn: vi.fn() },
    configuration: { read: () => ({ exclude: [] }) },
    context: {
      globalState: {
        get: (key: string) => memory.get(key),
        update: async (key: string, value: unknown) => {
          memory.set(key, value);
        },
      },
    },
  } as unknown as FeatureHost);
  return memory;
}

const selectModel = () => editor.commands.get('clawAI.inlineCompletion.selectModel')?.();
const togglePause = () => editor.commands.get('clawAI.inlineCompletion.togglePause')?.();

beforeEach(() => {
  editor.settings.clear();
  editor.commands.clear();
  editor.trusted.value = true;
  vi.clearAllMocks();
  editor.quickPick.mockReset();
  editor.information.mockResolvedValue(undefined);
  editor.registerProvider.mockReset();
  editor.registerProvider.mockReturnValue({ dispose: vi.fn() });
});

describe('clawAI.inlineCompletion.selectModel', () => {
  it('stores the picked model and lists only models the plan allows', async () => {
    const memory = start();
    editor.quickPick.mockImplementationOnce(async (items: { modelKey: string }[]) => items[1]);
    await selectModel();
    const labels = (editor.quickPick.mock.calls[0]?.[0] as { description: string }[]).map(
      (item) => item.description,
    );
    expect(labels).toEqual(['P:fast', 'L:local']);
    expect(memory.get(MODEL_KEY)).toBe('L:local');
  });

  it('offers only models on the machine for a local-only user', async () => {
    start({ routingMode: 'LOCAL_ONLY' });
    editor.quickPick.mockResolvedValueOnce(undefined);
    await selectModel();
    const keys = (editor.quickPick.mock.calls[0]?.[0] as { modelKey: string }[]).map(
      (item) => item.modelKey,
    );
    expect(keys).toEqual(['L:local']);
  });

  it('marks the current model with a check', async () => {
    start({}, 'P:fast');
    editor.quickPick.mockResolvedValueOnce(undefined);
    await selectModel();
    const [first, second] = editor.quickPick.mock.calls[0]?.[0] as { label: string }[];
    expect(first?.label).toBe('$(check) Fast');
    expect(second?.label).toBe('Local');
  });

  it('keeps the old model when the picker is dismissed', async () => {
    const memory = start({}, 'P:fast');
    editor.quickPick.mockResolvedValueOnce(undefined);
    await selectModel();
    expect(memory.get(MODEL_KEY)).toBe('P:fast');
  });

  it('tells a signed-out user to sign in and opens no picker', async () => {
    const memory = start({ models: [] });
    await selectModel();
    expect(editor.quickPick).not.toHaveBeenCalled();
    expect(editor.information.mock.calls[0]?.[0]).toContain('Sign in to ClawAI');
    expect(memory.size).toBe(0);
  });

  it('points to the settings after the pick when the feature is still off', async () => {
    start();
    editor.quickPick.mockImplementationOnce(async (items: unknown[]) => items[0]);
    await selectModel();
    expect(editor.information.mock.calls[0]?.[0]).toContain('Turn it on in your user settings');
  });
});

describe('clawAI.inlineCompletion.togglePause', () => {
  it('offers the settings, not a pause, while the feature is off', async () => {
    start({}, 'P:fast');
    await togglePause();
    expect(editor.information.mock.calls[0]?.[0]).toContain('Inline completion is off');
    expect(editor.registerProvider).not.toHaveBeenCalled();
  });

  it('opens the model picker when on but no model was chosen', async () => {
    editor.settings.set('inlineCompletion.enabled', true);
    start();
    editor.quickPick.mockResolvedValueOnce(undefined);
    await togglePause();
    expect(editor.quickPick).toHaveBeenCalledTimes(1);
  });

  it('stops listening when paused and listens again on the second call', async () => {
    editor.settings.set('inlineCompletion.enabled', true);
    const registration = { dispose: vi.fn() };
    editor.registerProvider.mockReturnValue(registration);
    start({}, 'P:fast');
    expect(editor.registerProvider).toHaveBeenCalledTimes(1);
    await togglePause();
    expect(editor.status.text).toContain('Tab: paused');
    expect(registration.dispose).toHaveBeenCalledTimes(1);
    await togglePause();
    expect(editor.status.text).toContain('Tab: on');
    expect(editor.registerProvider).toHaveBeenCalledTimes(2);
  });

  it('says why nothing happens in an untrusted workspace', async () => {
    editor.settings.set('inlineCompletion.enabled', true);
    editor.trusted.value = false;
    start({}, 'P:fast');
    await togglePause();
    expect(editor.information.mock.calls[0]?.[0]).toContain('trusted workspace');
  });

  it('says why nothing happens under zero retention', async () => {
    editor.settings.set('inlineCompletion.enabled', true);
    const active = vi.spyOn(zeroRetentionPosture, 'active').mockReturnValue(true);
    start({}, 'P:fast');
    await togglePause();
    active.mockRestore();
    expect(editor.information.mock.calls[0]?.[0]).toContain('zero data retention');
  });
});
