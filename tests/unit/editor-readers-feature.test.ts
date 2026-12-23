import { beforeEach, describe, expect, it, vi } from 'vitest';

const editor = vi.hoisted(() => {
  class FakeUri {
    readonly path: string;
    readonly scheme: string;
    constructor(path: string, scheme = 'file') {
      this.path = path;
      this.scheme = scheme;
    }
    static file(path: string): FakeUri {
      return new FakeUri(path);
    }
    static parse(value: string): FakeUri {
      return new FakeUri(value, 'other');
    }
    toString(): string {
      return `${this.scheme}:${this.path}`;
    }
  }
  class TabInputText {
    readonly uri: FakeUri;
    constructor(uri: FakeUri) {
      this.uri = uri;
    }
  }
  class TabInputNotebook extends TabInputText {}
  class TabInputCustom extends TabInputText {}
  class TabInputTextDiff {
    readonly original: FakeUri;
    readonly modified: FakeUri;
    constructor(original: FakeUri, modified: FakeUri) {
      this.original = original;
      this.modified = modified;
    }
  }
  class DebugStackFrame {
    readonly session: unknown;
    readonly threadId: number;
    readonly frameId: number;
    constructor(session: unknown, threadId: number, frameId: number) {
      this.session = session;
      this.threadId = threadId;
      this.frameId = frameId;
    }
  }
  const state = {
    FakeUri,
    TabInputText,
    TabInputTextDiff,
    TabInputNotebook,
    TabInputCustom,
    DebugStackFrame,
    trusted: true,
    toolSetting: undefined as boolean | undefined,
    commands: new Map<string, () => Promise<void>>(),
    executeCommand: vi.fn(async () => undefined),
    captures: new Map<unknown, unknown>(),
    diagnostics: [] as unknown[],
    debug: { activeStackItem: undefined as unknown },
    showQuickPick: vi.fn(),
    showInformationMessage: vi.fn(),
    window: {
      tabGroups: { all: [] as unknown[] },
      activeTextEditor: undefined as unknown,
      visibleTextEditors: [] as unknown[],
      activeTerminal: undefined as unknown,
      terminals: [] as unknown[],
    },
  };
  return state;
});

vi.mock('vscode', () => ({
  l10n: { t: (message: string) => message },
  Uri: editor.FakeUri,
  TabInputText: editor.TabInputText,
  TabInputTextDiff: editor.TabInputTextDiff,
  TabInputNotebook: editor.TabInputNotebook,
  TabInputCustom: editor.TabInputCustom,
  DebugStackFrame: editor.DebugStackFrame,
  DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2, Hint: 3 },
  debug: editor.debug,
  commands: {
    registerCommand: (id: string, callback: () => Promise<void>) => {
      editor.commands.set(id, callback);
      return { dispose: vi.fn() };
    },
    executeCommand: editor.executeCommand,
  },
  languages: { getDiagnostics: () => editor.diagnostics },
  window: Object.assign(editor.window, {
    showQuickPick: editor.showQuickPick,
    showInformationMessage: editor.showInformationMessage,
  }),
  workspace: {
    get isTrusted() {
      return editor.trusted;
    },
    getConfiguration: () => ({
      inspect: () => ({ globalValue: editor.toolSetting, workspaceValue: true }),
    }),
  },
}));
vi.mock('../../src/services/command-failure-notice', () => ({
  withFailureNotice: (run: () => Promise<void>) => run(),
}));
vi.mock('../../src/infrastructure/vscode-terminal-capture', () => ({
  VscodeTerminalTracker: class {
    capture = (terminal: unknown) => editor.captures.get(terminal);
    dispose = vi.fn();
  },
}));

import { EDITOR_READERS } from '../../src/infrastructure/editor-readers-holder.constants';
import { registerEditorReaders } from '../../src/services/features/editor-readers-feature';
import { fakeGenericToken } from '../helpers/fake-secrets';

import type { EditorReaders } from '../../src/core/editor-readers.types';

const secret = fakeGenericToken();
const uri = (path: string) => new editor.FakeUri(path);
const insert = vi.fn(async (_block: string) => undefined);
const snapshot = vi.fn();
const uriFor = vi.fn();
const panel = { send: async (_payload: unknown): Promise<void> => undefined };

const host = {
  workspaceScope: {
    selectedFolder: () => ({ uri: uri('/repo') }),
    owns: (candidate: { path: string }) => candidate.path.startsWith('/repo/'),
    relativePath: (candidate: { path: string }) => candidate.path.slice('/repo/'.length),
  },
  configuration: { read: () => ({ exclude: ['dist/**'] }) },
  studio: { files: { snapshot, uriFor } },
  chatView: {
    appendToComposer: insert,
    extras: {
      on: (_id: string, handler: (payload: unknown) => Promise<void>) => {
        panel.send = handler;
        return { dispose: vi.fn() };
      },
    },
  },
};

function readers(): EditorReaders {
  const current = EDITOR_READERS.current();
  if (current === undefined) throw new Error('nothing attached');
  return current;
}

function textEditor(path: string, text: string) {
  return {
    document: { uri: uri(path), isDirty: true, getText: () => text },
    selection: { isEmpty: text === '', start: { line: 4 }, end: { line: 6 } },
  };
}

function pauseAt(customRequest: (command: string) => Promise<unknown>): void {
  const session = { id: 's', name: 'Launch', type: 'node', customRequest };
  editor.debug.activeStackItem = new editor.DebugStackFrame(session, 1, 10);
}

async function run(command: string): Promise<void> {
  await editor.commands.get(command)?.();
}

async function pick(label: string): Promise<void> {
  editor.showQuickPick.mockImplementation(async (choices: { label: string }[]) =>
    choices.find((choice) => choice.label === label),
  );
  await run('clawAI.attachFromEditor');
}

beforeEach(() => {
  vi.clearAllMocks();
  editor.trusted = true;
  editor.toolSetting = undefined;
  editor.captures.clear();
  editor.diagnostics = [];
  editor.debug.activeStackItem = undefined;
  editor.window.activeTextEditor = undefined;
  editor.window.visibleTextEditors = [];
  editor.window.activeTerminal = undefined;
  editor.window.terminals = [];
  editor.window.tabGroups.all = [];
  snapshot.mockResolvedValue({ kind: 'file', text: '# mine\nprivate/\n' });
  uriFor.mockReset().mockResolvedValue(uri('/repo/src/a.ts'));
  registerEditorReaders(host as never);
});

describe('the workspace.editor switch', () => {
  it('is on only from the user setting, never from the workspace', () => {
    expect(readers().enabled()).toBe(false);
    editor.toolSetting = true;
    expect(readers().enabled()).toBe(true);
  });
});

describe('reading the editor', () => {
  it('lists open files and only counts the ones it may not name', async () => {
    const tab = (input: unknown, isActive = false) => ({ input, isActive, isDirty: isActive });
    editor.window.tabGroups.all = [
      {
        isActive: true,
        tabs: [
          tab(new editor.TabInputText(uri('/repo/src/a.ts')), true),
          tab(new editor.TabInputTextDiff(uri('/old'), uri('/repo/src/b.ts'))),
          tab(new editor.TabInputText(uri('/repo/private/plan.md'))),
          tab(new editor.TabInputText(uri('/repo/dist/out.js'))),
          tab(new editor.TabInputText(uri('/repo/.env'))),
          tab(new editor.TabInputText(uri('/home/me/notes.txt'))),
          tab({ viewType: 'chat' }),
        ],
      },
    ];

    await expect(readers().openEditors()).resolves.toEqual({
      editors: [
        { path: 'src/a.ts', active: true, dirty: true },
        { path: 'src/b.ts', active: false, dirty: false },
      ],
      notShown: 5,
    });
  });

  it('returns the selection masked, with its lines', async () => {
    editor.window.activeTextEditor = textEditor('/repo/src/a.ts', `password = "${secret}"`);

    const view = await readers().selection();

    expect(view).toMatchObject({ path: 'src/a.ts', startLine: 5, endLine: 7, dirty: true });
    expect(view?.text).not.toContain(secret);
  });

  it('returns no selection from an excluded file or a link out of the folder', async () => {
    editor.window.activeTextEditor = textEditor('/repo/private/plan.md', 'plan');
    await expect(readers().selection()).resolves.toBeUndefined();

    editor.window.activeTextEditor = textEditor('/repo/src/link.ts', 'plan');
    uriFor.mockRejectedValue(new Error('outside'));
    await expect(readers().selection()).rejects.toThrow('outside');
  });

  it('reads nothing while the ignore file cannot be read', async () => {
    snapshot.mockResolvedValue({ kind: 'file' });

    await expect(readers().openEditors()).rejects.toThrow('could not be read');
  });

  it('leaves out problems of excluded files and masks messages', async () => {
    const problem = {
      range: { start: { line: 0, character: 1 } },
      severity: 0,
      message: `password=${secret}`,
    };
    editor.diagnostics = [
      [uri('/repo/src/a.ts'), [problem]],
      [uri('/repo/private/plan.md'), [problem]],
      [uri('/other/x.ts'), [problem]],
    ];

    const view = await readers().problems({ minimumSeverity: 'warning', maxResults: 10 });

    expect(view.diagnostics.map(({ path }) => path)).toEqual(['src/a.ts']);
    expect(view.total).toBe(1);
    expect(JSON.stringify(view)).not.toContain(secret);
  });

  it('returns the last commands with the active terminal first', () => {
    const [bash, zsh] = [{ name: 'bash' }, { name: 'zsh' }];
    editor.window.terminals = [bash, { name: 'silent' }, zsh];
    editor.window.activeTerminal = zsh;
    editor.captures.set(bash, { terminalName: 'bash', output: 'ok' });
    editor.captures.set(zsh, {
      terminalName: 'zsh',
      command: `login --password=${secret}`,
      output: `TOKEN=${secret}`,
    });

    const commands = readers().terminalCommands();

    expect(commands.map(({ terminal }) => terminal)).toEqual(['zsh', 'bash']);
    expect(JSON.stringify(commands)).not.toContain(secret);
    expect(readers().terminalCommands('bash')).toHaveLength(1);
  });

  it('reads a paused program, and nothing when none is paused', async () => {
    await expect(readers().debugState(2)).resolves.toBeUndefined();
    const replies: Record<string, unknown> = {
      threads: { threads: [{ id: 1, name: 'main' }] },
      stackTrace: {
        stackFrames: [
          { id: 10, name: 'hidden', line: 1, source: { path: '/repo/private/k.ts' } },
          { id: 11, name: 'run', line: 7, source: { path: '/repo/src/a.ts' } },
        ],
      },
      scopes: { scopes: [{ name: 'Local', variablesReference: 5, expensive: false }] },
      variables: { variables: [{ name: 'n', value: '3', variablesReference: 0 }] },
    };
    pauseAt(async (command) => replies[command]);

    const state = await readers().debugState(2);

    expect(state?.stack.map(({ source }) => source)).toEqual(['[excluded file]', 'src/a.ts']);
    expect(state?.scopes[0]?.variables).toEqual([{ name: 'n', value: '3' }]);
  });
});

describe('attaching by hand', () => {
  it('works while the agent tool is off, and puts the block in the message box', async () => {
    editor.window.activeTextEditor = textEditor('/repo/src/a.ts', 'const a = 1;');

    await pick('Selected text');

    expect(insert).toHaveBeenCalledOnce();
    expect(insert.mock.calls[0]?.[0]).toContain('src/a.ts lines 5-7 (unsaved)\nconst a = 1;');
  });

  it('uses the existing command for the terminal', async () => {
    await pick('Last terminal command');

    expect(editor.executeCommand).toHaveBeenCalledWith('clawAI.attachTerminalOutput');
  });

  it.each(['Selected text', 'Open files', 'Problems', 'Paused debugger'])(
    'says so when there is nothing to attach: %s',
    async (label) => {
      await pick(label);

      expect(insert).not.toHaveBeenCalled();
      expect(editor.showInformationMessage).toHaveBeenCalledOnce();
    },
  );

  it('does nothing when the choice is dismissed', async () => {
    await pick('no such choice');

    expect(insert).not.toHaveBeenCalled();
  });

  it('reads nothing in an untrusted workspace', async () => {
    editor.trusted = false;
    const customRequest = vi.fn();
    pauseAt(customRequest);

    await run('clawAI.attachDebugState');
    await run('clawAI.attachFromEditor');

    expect(customRequest).not.toHaveBeenCalled();
    expect(editor.showQuickPick).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
  });

  it('opens the choice from the panel and ignores any other message', async () => {
    await panel.send({ type: 'attach', what: 'terminal' });
    await panel.send('attach');
    expect(editor.executeCommand).not.toHaveBeenCalled();

    await panel.send({ type: 'attach' });
    expect(editor.executeCommand).toHaveBeenCalledWith('clawAI.attachFromEditor');
  });
});
