import { beforeEach, describe, expect, it, vi } from 'vitest';

const editor = vi.hoisted(() => ({
  settings: new Map<string, unknown>(),
  commands: new Map<string, () => Promise<void>>(),
  trusted: true,
  showQuickPick: vi.fn(),
  showWarningMessage: vi.fn(),
  showInformationMessage: vi.fn(),
  openTextDocument: vi.fn(),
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
    showTextDocument: vi.fn(),
  },
  workspace: {
    get isTrusted() {
      return editor.trusted;
    },
    fs: {
      stat: async () => ({ type: 1, size: 1 }),
      readFile: async () => new Uint8Array(),
    },
    getConfiguration: () => ({
      inspect: (key: string) => ({
        globalValue: editor.settings.get(key),
        workspaceValue: editor.settings.get(`workspace:${key}`),
      }),
      update: async (key: string, value: unknown) => {
        editor.settings.set(key, value);
      },
    }),
    openTextDocument: editor.openTextDocument,
  },
}));

import { registerModelTeam } from '../../src/services/features/model-team-feature';
import { modelTeamExtra } from '../../src/webview/extras/model-team-extra';

import type { ChatExtraHandler } from '../../src/webview/chat-extras.types';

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
  costClass: key === 'P1:one' ? 'PREMIUM' : undefined,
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

function register() {
  const ask = vi.fn(async (request: { modelKey?: string }) =>
    request.modelKey === undefined
      ? '{"decisions":[{"id":"F1","decision":"accept","reason":"shown"}]}'
      : '{"findings":[{"title":"Bug","severity":"high","confidence":"high","path":"src/a.ts","evidence":"e","impact":"i","fix":"f"}]}',
  );
  const appendToComposer = vi.fn(async () => undefined);
  const postExtra = vi.fn(async () => undefined);
  const execute = vi.fn(async (request: { operation: string }) => ({
    output: request.operation === 'diff' ? 'diff --git a/src/a.ts b/src/a.ts\n+new\n' : '',
  }));
  let handler: ChatExtraHandler | undefined;
  registerModelTeam({
    context: { globalState: memento(), workspaceState: memento() },
    state: {
      snapshot: {
        connected: true,
        user: { id: 'user-1' },
        models,
        routingMode: 'MANUAL_MODEL',
        selectedModel: 'P0:main',
      },
      subscribe: () => () => undefined,
    },
    logger: { warn: vi.fn(), error: vi.fn() },
    configuration: { read: () => ({ exclude: [] }) },
    workspaceScope: {
      snapshot: () => ({ selectedFolderKey: 'folder' }),
      selectedFolder: () => ({ uri: { path: '/work' } }),
    },
    chatView: {
      postExtra,
      appendToComposer,
      extras: {
        on: (_id: string, listener: ChatExtraHandler) => {
          handler = listener;
          return { dispose: () => undefined };
        },
      },
    },
    models: { ask },
    studio: { git: { execute } },
  } as never);
  const panel = { sessionId: 's', reply: vi.fn(async () => undefined) };
  return {
    ask,
    appendToComposer,
    execute,
    panel,
    send: async (payload: unknown) => handler?.(payload, panel),
  };
}

const run = async (name: string): Promise<void> =>
  editor.commands.get(`clawAI.modelTeam.${name}`)?.();

interface Pick {
  readonly label: string;
  readonly description: string;
}

/** Picks helpers by name and answers every modal with its first button. */
function choose(...names: string[]): void {
  editor.showQuickPick.mockImplementation(async (items: readonly Pick[]) =>
    items.filter((item) => names.includes(item.label)),
  );
  editor.showWarningMessage.mockImplementation(
    async (_message: string, _options: unknown, first: unknown) => first,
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
    editor.openTextDocument,
    editor.executeCommand,
  ]) {
    mock.mockReset();
  }
});

describe('setting up the model team', () => {
  it('offers the catalogue without the running model, with each cost class', async () => {
    register();
    choose('one');
    await run('setUp');
    const items = editor.showQuickPick.mock.calls[0]?.[0] as readonly Pick[];
    expect(items.map((item) => item.label).sort()).toEqual(['one', 'three', 'two']);
    expect(items.find((item) => item.label === 'one')?.description).toBe('P1 · Premium cost');
    expect(items.find((item) => item.label === 'two')?.description).toBe('P2 · Cost unknown');
  });

  it('warns about the cost, asks per provider, then switches on', async () => {
    register();
    choose('one', 'two');
    await run('setUp');
    const messages = editor.showWarningMessage.mock.calls.map(([message]) => String(message));
    expect(messages).toEqual([
      'Turn on the model team?',
      'Send code changes to P1?',
      'Send code changes to P2?',
    ]);
    const options = editor.showWarningMessage.mock.calls[0]?.[1] as { detail: string };
    expect(options.detail).toContain('one (Premium cost)');
    expect(options.detail).toContain('your own plan or credit');
    expect(editor.settings.get('modelTeam.helpers')).toEqual(['P1:one', 'P2:two']);
    expect(editor.settings.get('modelTeam.enabled')).toBe(true);
  });

  it('stays off when the cost or a provider is refused, or when three are picked', async () => {
    register();
    choose('one');
    editor.showWarningMessage.mockResolvedValue(undefined);
    await run('setUp');
    editor.showWarningMessage.mockResolvedValueOnce('Turn on').mockResolvedValue(undefined);
    await run('setUp');
    choose('one', 'two', 'three');
    await run('setUp');
    expect(editor.settings.size).toBe(0);
  });

  it('does not open in an untrusted workspace', async () => {
    register();
    editor.trusted = false;
    await run('setUp');
    expect(editor.showQuickPick).not.toHaveBeenCalled();
  });
});

describe('reviewing', () => {
  it('reviews, shows the decision and hands accepted fixes to the message box', async () => {
    const team = register();
    choose('one');
    await run('setUp');
    await run('reviewNow');
    expect(team.ask.mock.calls.map(([request]) => request.modelKey)).toEqual(['P1:one', undefined]);

    await team.send({ action: 'state' });
    expect(team.panel.reply).toHaveBeenCalledWith(
      expect.objectContaining({ visible: true, canFix: true }),
    );
    await team.send({ action: 'fix' });
    expect(team.appendToComposer).toHaveBeenCalledWith(expect.stringContaining('src/a.ts Bug'));

    await team.send({ action: 'log' });
    const document = editor.openTextDocument.mock.calls[0]?.[0] as { content: string };
    expect(document.content).toContain('F1 Accepted: Bug');
    expect(document.content).toContain('Reason: shown');
  });

  it('only ever reads from git', async () => {
    const team = register();
    choose('one');
    await run('setUp');
    await run('reviewNow');
    expect(team.execute.mock.calls.map(([request]) => request.operation).sort()).toEqual([
      'diff',
      'status',
    ]);
  });

  it('asks again before sending after consent is withdrawn', async () => {
    const team = register();
    choose('one');
    await run('setUp');
    await run('withdrawConsent');
    editor.showWarningMessage.mockReset().mockResolvedValue(undefined);
    await run('reviewNow');
    expect(editor.showWarningMessage).toHaveBeenCalledOnce();
    expect(team.ask).not.toHaveBeenCalled();
  });

  it('ignores workspace settings: a repository cannot switch it on', async () => {
    const team = register();
    editor.settings.set('workspace:modelTeam.enabled', true);
    editor.settings.set('workspace:modelTeam.helpers', ['P1:one']);
    await run('reviewNow');
    expect(team.ask).not.toHaveBeenCalled();
  });

  it('ignores a message from the panel that is not one of its actions', async () => {
    const team = register();
    await team.send({ action: 'enable' });
    await team.send({ action: 'state', extra: true });
    await team.send(null);
    expect(team.panel.reply).not.toHaveBeenCalled();
  });

  it('turns off', async () => {
    register();
    choose('one');
    await run('setUp');
    await run('turnOff');
    expect(editor.settings.get('modelTeam.enabled')).toBe(false);
  });
});

it('draws hidden markup that uses only translated words', () => {
  const markup = modelTeamExtra.markup?.((message) => `[${message}]`) ?? '';
  expect(markup).toContain('id="modelTeam"');
  expect(markup).toMatch(/<section[^>]* hidden>/u);
  const words = markup.replaceAll(/<[^>]*>/gu, ' ').replaceAll(/\[[^\]]*\]/gu, ' ');
  expect(words.trim()).toBe('');
});
