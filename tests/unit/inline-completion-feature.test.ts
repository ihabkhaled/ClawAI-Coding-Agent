import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Handler = (...values: unknown[]) => unknown;

const editor = vi.hoisted(() => ({
  settings: new Map<string, unknown>(),
  workspaceSettings: new Map<string, unknown>(),
  commands: new Map<string, (...values: unknown[]) => unknown>(),
  configurationListeners: new Set<(event: unknown) => void>(),
  trusted: { value: true },
  status: { text: '', tooltip: '', show: vi.fn(), dispose: vi.fn() },
  createStatusBarItem: vi.fn(),
  registerProvider: vi.fn(),
  unregister: vi.fn(),
  showInformationMessage: vi.fn(),
  showWarningMessage: vi.fn(),
  showQuickPick: vi.fn(),
  executeCommand: vi.fn(),
  mayCompleteFile: vi.fn(),
}));

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...values: string[]) =>
      message.replace(/\{(\d+)\}/gu, (_match, index: string) => values[Number(index)] ?? ''),
  },
  InlineCompletionItem: class {
    constructor(readonly insertText: string) {}
  },
  Range: class {
    constructor(readonly start?: unknown) {}
  },
  StatusBarAlignment: { Right: 2 },
  languages: { registerInlineCompletionItemProvider: editor.registerProvider },
  commands: {
    executeCommand: editor.executeCommand,
    registerCommand: (id: string, handler: (...values: unknown[]) => unknown) => {
      editor.commands.set(id, handler);
      return { dispose: () => editor.commands.delete(id) };
    },
  },
  window: {
    createStatusBarItem: editor.createStatusBarItem,
    showInformationMessage: editor.showInformationMessage,
    showWarningMessage: editor.showWarningMessage,
    showQuickPick: editor.showQuickPick,
  },
  workspace: {
    get isTrusted() {
      return editor.trusted.value;
    },
    getConfiguration: () => ({
      get: (key: string) => editor.workspaceSettings.get(key) ?? editor.settings.get(key),
      inspect: (key: string) => ({
        globalValue: editor.settings.get(key),
        workspaceValue: editor.workspaceSettings.get(key),
      }),
    }),
    getWorkspaceFolder: () => ({ uri: { fsPath: '/work' } }),
    onDidChangeConfiguration: (listener: (event: unknown) => void) => {
      editor.configurationListeners.add(listener);
      return { dispose: () => editor.configurationListeners.delete(listener) };
    },
    onDidGrantWorkspaceTrust: () => ({ dispose: () => undefined }),
  },
}));
vi.mock('../../src/services/inline-completion-file-guard', () => ({
  mayCompleteFile: editor.mayCompleteFile,
}));

import { zeroRetentionPosture } from '../../src/core/zero-retention-posture';
import { ZERO_RETENTION_OFF } from '../../src/core/zero-retention.constants';
import { registerInlineCompletion } from '../../src/services/features/inline-completion-feature';
import {
  INLINE_DEBOUNCE_MS,
  INLINE_MODEL_STATE_KEY,
  INLINE_SELECT_MODEL_COMMAND,
  INLINE_TOGGLE_COMMAND,
  INLINE_USAGE_STATE_KEY,
} from '../../src/services/inline-completion.constants';

import type { FeatureHost } from '../../src/services/feature-host.types';

const ENABLED = 'inlineCompletion.enabled';
const CAP = 'inlineCompletion.maxRequestsPerDay';
const MODEL = { key: 'P:fast', displayName: 'Fast', isLocal: false };

interface Offered {
  readonly insertText: string;
}

interface Provider {
  provideInlineCompletionItems: (...values: unknown[]) => Promise<Offered[]>;
}

function typing(): { token: unknown; stop: () => void } {
  const listeners = new Set<() => void>();
  const token = {
    isCancellationRequested: false,
    onCancellationRequested: (listener: () => void) => {
      listeners.add(listener);
      return { dispose: () => listeners.delete(listener) };
    },
  };
  return {
    token,
    stop: () => {
      token.isCancellationRequested = true;
      for (const listener of [...listeners]) listener();
    },
  };
}

function codeFile(text: string, scheme = 'file'): unknown {
  return {
    uri: { scheme, fsPath: '/work/a.ts', toString: () => 'file:///work/a.ts' },
    languageId: 'typescript',
    getText: () => text,
    offsetAt: () => text.length,
  };
}

describe('inline completion', () => {
  const ask = vi.fn();
  const memory = new Map<string, unknown>();
  const snapshot = {
    connected: true,
    routingMode: 'AUTO',
    models: [MODEL] as Record<string, unknown>[],
  };
  let registered: readonly { dispose(): unknown }[] = [];

  function start(): void {
    registered = registerInlineCompletion({
      state: { snapshot },
      models: { ask },
      logger: { warn: vi.fn() },
      configuration: { read: () => ({ exclude: ['**/dist/**'] }) },
      context: {
        globalState: {
          get: (key: string) => memory.get(key),
          update: (key: string, value: unknown) => {
            memory.set(key, value);
            return Promise.resolve();
          },
        },
      },
    } as unknown as FeatureHost);
  }

  function run(command: string): Promise<unknown> {
    const handler: Handler | undefined = editor.commands.get(command);
    if (handler === undefined) throw new Error(`${command} is not registered`);
    return Promise.resolve(handler());
  }

  function provide(text: string, token = typing().token, scheme?: string): Promise<Offered[]> {
    const provider = editor.registerProvider.mock.calls.at(-1)?.[1] as Provider;
    return provider.provideInlineCompletionItems(codeFile(text, scheme), {}, {}, token);
  }

  async function complete(text: string, scheme?: string): Promise<string[]> {
    const answer = provide(text, typing().token, scheme);
    await vi.advanceTimersByTimeAsync(INLINE_DEBOUNCE_MS);
    return (await answer).map((item) => item.insertText);
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetAllMocks();
    editor.settings.clear();
    editor.workspaceSettings.clear();
    editor.trusted.value = true;
    editor.createStatusBarItem.mockReturnValue(editor.status);
    editor.registerProvider.mockReturnValue({ dispose: editor.unregister });
    editor.showInformationMessage.mockResolvedValue(undefined);
    editor.showWarningMessage.mockResolvedValue(undefined);
    editor.mayCompleteFile.mockResolvedValue(true);
    ask.mockResolvedValue('compute();');
    memory.clear();
    memory.set(INLINE_MODEL_STATE_KEY, MODEL.key);
    editor.settings.set(ENABLED, true);
    snapshot.connected = true;
    snapshot.routingMode = 'AUTO';
    snapshot.models = [MODEL];
  });

  afterEach(() => {
    for (const item of registered) item.dispose();
    registered = [];
    zeroRetentionPosture.set(ZERO_RETENTION_OFF);
    vi.useRealTimers();
  });

  describe('when it may listen', () => {
    it('registers nothing and shows nothing while off, even if the repository says on', () => {
      editor.settings.clear();
      editor.workspaceSettings.set(ENABLED, true);
      start();

      expect(editor.registerProvider).not.toHaveBeenCalled();
      expect(editor.createStatusBarItem).not.toHaveBeenCalled();
    });

    it('stays out of an untrusted workspace', () => {
      editor.trusted.value = false;
      start();

      expect(editor.registerProvider).not.toHaveBeenCalled();
    });

    it('starts and stops with the setting', () => {
      editor.settings.set(ENABLED, false);
      start();
      const change = (): void => {
        for (const listener of editor.configurationListeners) {
          listener({ affectsConfiguration: () => true });
        }
      };

      editor.settings.set(ENABLED, true);
      change();
      expect(editor.registerProvider).toHaveBeenCalledTimes(1);
      editor.settings.set(ENABLED, false);
      change();
      expect(editor.unregister).toHaveBeenCalledTimes(1);
    });

    it('stops as soon as zero data retention turns on', () => {
      start();
      zeroRetentionPosture.set({ active: true, source: 'organization' });

      expect(editor.unregister).toHaveBeenCalledTimes(1);
      expect(editor.status.text).toContain('zero retention');
    });

    it('pauses and resumes from the status bar', async () => {
      start();
      await run(INLINE_TOGGLE_COMMAND);
      expect(editor.unregister).toHaveBeenCalledTimes(1);
      expect(editor.status.text).toContain('paused');
      await run(INLINE_TOGGLE_COMMAND);
      expect(editor.registerProvider).toHaveBeenCalledTimes(2);
    });
  });

  describe('choosing a model', () => {
    it('offers the signed-in catalogue and starts with the pick', async () => {
      memory.clear();
      snapshot.models = [MODEL, { ...MODEL, key: 'P:barred', allowed: false }];
      editor.showQuickPick.mockImplementation((items: unknown[]) => Promise.resolve(items[0]));
      start();
      expect(editor.registerProvider).not.toHaveBeenCalled();
      await run(INLINE_SELECT_MODEL_COMMAND);

      expect(editor.showQuickPick.mock.calls[0]?.[0]).toHaveLength(1);
      expect(memory.get(INLINE_MODEL_STATE_KEY)).toBe(MODEL.key);
      expect(editor.registerProvider).toHaveBeenCalledTimes(1);
    });

    it('never sends to a cloud model when prompts must stay local', async () => {
      snapshot.routingMode = 'LOCAL_ONLY';
      start();

      expect(await complete('let a = ')).toEqual([]);
      expect(ask).not.toHaveBeenCalled();
    });

    it('says so once, and asks no other model, when the chosen one is gone', async () => {
      snapshot.models = [{ ...MODEL, key: 'P:other' }];
      start();
      await complete('let a = ');
      await complete('let b = ');

      expect(ask).not.toHaveBeenCalled();
      expect(editor.showInformationMessage).toHaveBeenCalledTimes(1);
    });
  });

  describe('asking', () => {
    it('offers the cleaned answer and counts one request', async () => {
      ask.mockResolvedValue('```ts\nlet a = compute();\n```');
      start();

      expect(await complete('let a = ')).toEqual(['compute();']);
      expect(ask.mock.calls[0]?.[0]).toMatchObject({ modelKey: MODEL.key });
      expect(memory.get(INLINE_USAGE_STATE_KEY)).toMatchObject({ count: 1 });
    });

    it('answers from memory while the suggestion is typed out', async () => {
      start();
      await complete('let a = ');

      expect(await complete('let a = comp')).toEqual(['ute();']);
      expect(ask).toHaveBeenCalledTimes(1);
    });

    it('sends nothing when the user types on before the pause', async () => {
      start();
      const { token, stop } = typing();
      const answer = provide('let a = ', token);
      stop();
      await vi.advanceTimersByTimeAsync(INLINE_DEBOUNCE_MS);

      expect(await answer).toEqual([]);
      expect(ask).not.toHaveBeenCalled();
    });

    it('stops the request in flight when the user types on, without backing off', async () => {
      ask.mockImplementationOnce(
        (_input: unknown, signal: AbortSignal) =>
          new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => {
              reject(new Error('stopped'));
            });
          }),
      );
      start();
      const { token, stop } = typing();
      const answer = provide('let a = ', token);
      await vi.advanceTimersByTimeAsync(INLINE_DEBOUNCE_MS);
      expect(ask).toHaveBeenCalledTimes(1);
      stop();

      expect(await answer).toEqual([]);
      expect(await complete('let b = ')).toEqual(['compute();']);
    });

    it('keeps one request in flight', async () => {
      let finish: (value: string) => void = () => undefined;
      ask.mockImplementationOnce(
        () =>
          new Promise<string>((resolve) => {
            finish = resolve;
          }),
      );
      start();
      const first = provide('let a = ');
      await vi.advanceTimersByTimeAsync(INLINE_DEBOUNCE_MS);

      expect(await complete('let b = ')).toEqual([]);
      expect(ask).toHaveBeenCalledTimes(1);
      finish('one;');
      expect(await first).toHaveLength(1);
    });
  });

  describe('limits and failures', () => {
    it('stops at the daily limit with one notice', async () => {
      editor.settings.set(CAP, 1);
      start();
      await complete('let a = ');
      await complete('let b = ');
      await complete('let c = ');

      expect(ask).toHaveBeenCalledTimes(1);
      expect(editor.showInformationMessage).toHaveBeenCalledTimes(1);
      expect(editor.status.text).toContain('daily limit');
    });

    it('ignores a larger limit written by the repository', async () => {
      editor.settings.set(CAP, 1);
      editor.workspaceSettings.set(CAP, 1_000);
      start();
      await complete('let a = ');
      await complete('let b = ');

      expect(ask).toHaveBeenCalledTimes(1);
    });

    it('waits after an error before asking again', async () => {
      ask.mockRejectedValueOnce(new Error('offline'));
      start();

      expect(await complete('let a = ')).toEqual([]);
      expect(await complete('let b = ')).toEqual([]);
      expect(ask).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(await complete('let b = ')).toEqual(['compute();']);
    });

    it('pauses with a notice when the plan or credit refuses', async () => {
      const refusal = Object.assign(new Error('refused'), { code: 'QUOTA_DAILY_EXCEEDED' });
      ask.mockRejectedValueOnce(refusal);
      start();
      await complete('let a = ');

      expect(editor.unregister).toHaveBeenCalledTimes(1);
      expect(editor.showWarningMessage).toHaveBeenCalledTimes(1);
      expect(editor.status.text).toContain('paused');
    });
  });

  describe('what is never sent', () => {
    it('sends and counts nothing for a file the guard refuses', async () => {
      editor.mayCompleteFile.mockResolvedValue(false);
      start();

      expect(await complete('let a = ')).toEqual([]);
      expect(ask).not.toHaveBeenCalled();
      expect(memory.has(INLINE_USAGE_STATE_KEY)).toBe(false);
      expect(editor.mayCompleteFile).toHaveBeenCalledWith('/work', '/work/a.ts', ['**/dist/**']);
    });

    it('sends nothing for a file that holds a key, or one that is not on disk', async () => {
      const armor = ['-----BEGIN', 'PRIVATE KEY-----'].join(' ');
      start();

      expect(await complete(`${armor}\nlet a = `)).toEqual([]);
      expect(await complete('let a = ', 'untitled')).toEqual([]);
      expect(ask).not.toHaveBeenCalled();
    });

    it('sends nothing when zero retention turns on while the file is being checked', async () => {
      editor.mayCompleteFile.mockImplementation(() => {
        zeroRetentionPosture.set({ active: true, source: 'setting' });
        return Promise.resolve(true);
      });
      start();

      expect(await complete('let a = ')).toEqual([]);
      expect(ask).not.toHaveBeenCalled();
    });
  });
});
