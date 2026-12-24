import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AutoReviewPort } from '../../src/core/auto-review.types';
import type { FeatureHost } from '../../src/services/feature-host.types';

const editor = vi.hoisted(() => ({
  settings: new Map<string, unknown>(),
  commands: new Map<string, () => Promise<void>>(),
  status: { text: '', tooltip: '', show: vi.fn(), hide: vi.fn(), dispose: vi.fn() },
  quickPick: vi.fn(),
  warning: vi.fn(),
  information: vi.fn(),
}));

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...values: unknown[]) =>
      values.reduce<string>(
        (text, value, index) => text.replaceAll(`{${String(index)}}`, String(value)),
        message,
      ),
  },
  env: { language: 'en' },
  ConfigurationTarget: { Global: 1 },
  StatusBarAlignment: { Right: 2 },
  Disposable: class {
    constructor(readonly dispose: () => void) {}
  },
  window: {
    createStatusBarItem: () => editor.status,
    showQuickPick: editor.quickPick,
    showWarningMessage: editor.warning,
    showInformationMessage: editor.information,
  },
  commands: {
    registerCommand: (id: string, run: () => Promise<void>) => {
      editor.commands.set(id, run);
      return { dispose: () => undefined };
    },
  },
  workspace: {
    isTrusted: true,
    getConfiguration: () => ({
      inspect: (key: string) => ({ globalValue: editor.settings.get(key) }),
      update: async (key: string, value: unknown) => {
        editor.settings.set(key, value);
      },
    }),
    onDidChangeConfiguration: () => ({ dispose: () => undefined }),
  },
}));

const { registerReviewedAutoMode } =
  await import('../../src/services/features/reviewed-auto-mode-feature');

const model = { key: 'OPENAI:reviewer', displayName: 'Reviewer One' };

function activate(snapshot: Record<string, unknown> = {}) {
  const memory = new Map<string, unknown>();
  const state = { connected: true, user: { id: 'user-1' }, models: [model], ...snapshot };
  const host = {
    state: { snapshot: state, subscribe: () => () => undefined },
    context: {
      globalState: {
        get: (key: string) => memory.get(key),
        update: async (key: string, value: unknown) => {
          memory.set(key, value);
        },
      },
    },
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    chatView: { postNotice: vi.fn(async () => undefined) },
    models: { ask: vi.fn() },
    studio: {
      policy: { autoReview: { attach: (_port: AutoReviewPort) => () => undefined } },
    },
  } as unknown as FeatureHost;
  registerReviewedAutoMode(host);
  return { memory };
}

const turnOn = () => editor.commands.get('clawAI.reviewedAutoMode.turnOn')?.();
const showDecisions = () => editor.commands.get('clawAI.reviewedAutoMode.showDecisions')?.();

beforeEach(() => {
  editor.settings.clear();
  editor.commands.clear();
  vi.clearAllMocks();
  editor.quickPick.mockReset();
  editor.warning.mockReset();
});

describe('clawAI.reviewedAutoMode.turnOn', () => {
  it('saves the model, switches on and remembers the agreement after the user confirms', async () => {
    const { memory } = activate();
    editor.quickPick.mockImplementationOnce(async (items: readonly unknown[]) => items[0]);
    editor.warning.mockResolvedValueOnce('Turn on');
    await turnOn();
    expect(editor.settings.get('reviewedAutoMode.enabled')).toBe(true);
    expect(editor.settings.get('reviewedAutoMode.model')).toBe(model.key);
    expect(memory.get('clawAI.reviewedAutoMode.confirmed')).toBe(`user-1 ${model.key}`);
    expect(editor.information.mock.calls[0]?.[0]).toContain('Reviewer One is the reviewer');
  });

  it('changes nothing when the user closes the model picker', async () => {
    activate();
    editor.quickPick.mockResolvedValueOnce(undefined);
    await turnOn();
    expect(editor.warning).not.toHaveBeenCalled();
    expect(editor.settings.size).toBe(0);
  });

  it('changes nothing when the user declines the confirmation', async () => {
    const { memory } = activate();
    editor.quickPick.mockImplementationOnce(async (items: readonly unknown[]) => items[0]);
    editor.warning.mockResolvedValueOnce(undefined);
    await turnOn();
    expect(editor.settings.size).toBe(0);
    expect(memory.size).toBe(0);
  });

  it('asks the person to sign in, and offers no picker, when signed out', async () => {
    activate({ connected: false, user: undefined });
    await turnOn();
    expect(editor.warning.mock.calls[0]?.[0]).toContain('Sign in');
    expect(editor.quickPick).not.toHaveBeenCalled();
    expect(editor.settings.size).toBe(0);
  });

  it('never offers the router or a model the plan does not allow as reviewer', async () => {
    activate({
      models: [
        model,
        { key: 'AUTO', displayName: 'Auto' },
        { key: 'X:locked', displayName: 'Locked', allowed: false },
      ],
    });
    editor.quickPick.mockResolvedValueOnce(undefined);
    await turnOn();
    const labels = (editor.quickPick.mock.calls[0]?.[0] as { label: string }[]).map(
      (item) => item.label,
    );
    expect(labels).toEqual(['Reviewer One']);
  });

  it('ignores a second call while the first picker is still open', async () => {
    activate();
    let release: (value: unknown) => void = () => undefined;
    editor.quickPick.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    const first = turnOn();
    await turnOn();
    expect(editor.quickPick).toHaveBeenCalledTimes(1);
    release(undefined);
    await first;
  });
});

describe('clawAI.reviewedAutoMode.showDecisions', () => {
  it('while off, lists no actions and says nothing has been reviewed', async () => {
    activate();
    editor.quickPick.mockResolvedValueOnce(undefined);
    await showDecisions();
    const [items, options] = editor.quickPick.mock.calls[0] ?? [];
    expect(items).toEqual([]);
    expect(options).toMatchObject({ placeHolder: 'No action has been reviewed yet.' });
  });

  it('offers to turn the mode off when on, and does so when picked', async () => {
    activate();
    editor.quickPick.mockImplementationOnce(async (items: readonly unknown[]) => items[0]);
    editor.warning.mockResolvedValueOnce('Turn on');
    await turnOn();

    editor.quickPick.mockImplementationOnce(async (items: { label: string }[]) =>
      items.find((item) => item.label === 'Turn off reviewed auto mode'),
    );
    await showDecisions();

    expect(editor.settings.get('reviewedAutoMode.enabled')).toBeUndefined();
    expect(editor.information.mock.calls.at(-1)?.[0]).toContain('Reviewed auto mode is off');
  });

  it('runs the setup again when the setting is on but never confirmed', async () => {
    activate();
    editor.settings.set('reviewedAutoMode.enabled', true);
    editor.quickPick.mockResolvedValueOnce(undefined);
    await showDecisions();
    expect(editor.quickPick.mock.calls[0]?.[1]).toMatchObject({
      title: 'Choose the model that reviews actions',
    });
  });
});
