import { beforeEach, describe, expect, it, vi } from 'vitest';

type Command = (...values: unknown[]) => Promise<void>;

const editor = vi.hoisted(() => {
  class FakeUri {
    readonly scheme: string;
    readonly path: string;
    constructor(path: string, scheme = 'file') {
      this.path = path;
      this.scheme = scheme;
    }
    static file(path: string): FakeUri {
      return new FakeUri(path);
    }
    static joinPath(base: FakeUri, path: string): FakeUri {
      return new FakeUri(`${base.path}/${path}`);
    }
  }
  const state = {
    FakeUri,
    trusted: true,
    commands: new Map<string, unknown>(),
    openFixRun: vi.fn(),
    stat: vi.fn(),
    capture: vi.fn(),
    showWarningMessage: vi.fn(),
    showInformationMessage: vi.fn(),
    registerCodeActionsProvider: vi.fn(() => ({ dispose: vi.fn() })),
    window: { activeTerminal: undefined, activeTextEditor: undefined, visibleTextEditors: [] } as {
      activeTerminal: unknown;
      activeTextEditor: unknown;
      visibleTextEditors: unknown[];
    },
  };
  return state;
});

vi.mock('vscode', () => ({
  l10n: { t: (message: string) => message },
  Uri: editor.FakeUri,
  FileType: { File: 1, Directory: 2 },
  CodeActionKind: { QuickFix: 'quickfix' },
  commands: {
    registerCommand: (id: string, callback: unknown) => {
      editor.commands.set(id, callback);
      return { dispose: vi.fn() };
    },
  },
  languages: { registerCodeActionsProvider: editor.registerCodeActionsProvider },
  window: {
    get activeTerminal() {
      return editor.window.activeTerminal;
    },
    get activeTextEditor() {
      return editor.window.activeTextEditor;
    },
    get visibleTextEditors() {
      return editor.window.visibleTextEditors;
    },
    showWarningMessage: editor.showWarningMessage,
    showInformationMessage: editor.showInformationMessage,
    showErrorMessage: vi.fn(),
  },
  workspace: {
    get isTrusted() {
      return editor.trusted;
    },
    fs: { stat: editor.stat },
  },
}));
vi.mock('../../src/services/command-failure-notice', () => ({
  withFailureNotice: (run: () => Promise<void>) => run(),
}));
vi.mock('../../src/services/open-fix-run', () => ({ openFixRun: editor.openFixRun }));
vi.mock('../../src/infrastructure/vscode-terminal-capture', () => ({
  VscodeTerminalTracker: class {
    capture = editor.capture;
    dispose = vi.fn();
  },
}));

import { registerFixWithClawai } from '../../src/services/features/fix-with-clawai-feature';

const folder = new editor.FakeUri('/repo');
const workspaceScope = {
  selectedFolder: () => ({ uri: folder }),
  owns: (uri: { path: string }) => uri.path.startsWith('/repo/'),
  relativePath: (uri: { path: string }) => uri.path.slice('/repo/'.length),
};

async function run(command: string, ...values: unknown[]): Promise<void> {
  await (editor.commands.get(command) as Command)(...values);
}

function opened(): Record<string, unknown> | undefined {
  return editor.openFixRun.mock.calls[0]?.[1] as Record<string, unknown> | undefined;
}

beforeEach(() => {
  vi.clearAllMocks();
  editor.trusted = true;
  editor.stat.mockReset().mockResolvedValue({ type: 1 });
  editor.window.activeTerminal = undefined;
  editor.window.activeTextEditor = undefined;
  editor.window.visibleTextEditors = [];
  registerFixWithClawai({ workspaceScope } as never);
});

const diagnostic = {
  kind: 'diagnostic',
  path: 'src/a.ts',
  line: 3,
  column: 5,
  message: 'Type mismatch',
};

describe('registerFixWithClawai', () => {
  it('registers a quick fix for every document', () => {
    expect(editor.registerCodeActionsProvider).toHaveBeenCalledWith('*', expect.anything(), {
      providedCodeActionKinds: ['quickfix'],
    });
  });

  it('opens a run from the quick fix', async () => {
    await run('clawAI.fixDiagnostic', diagnostic);

    expect(opened()).toMatchObject({ path: 'src/a.ts', range: { startLine: 3, startColumn: 5 } });
  });

  it.each([undefined, 'src/a.ts', { ...diagnostic, line: 0 }, { ...diagnostic, kind: 'other' }])(
    'refuses a malformed quick fix argument: %j',
    async (value) => {
      await run('clawAI.fixDiagnostic', value);

      expect(editor.openFixRun).not.toHaveBeenCalled();
      expect(editor.showWarningMessage).toHaveBeenCalledOnce();
    },
  );

  it('does nothing in an untrusted workspace', async () => {
    editor.trusted = false;
    await run('clawAI.fixDiagnostic', diagnostic);
    await run('clawAI.fixTerminalFailure');

    expect(editor.openFixRun).not.toHaveBeenCalled();
    expect(editor.capture).not.toHaveBeenCalled();
  });

  it('opens a run from a failure in the Testing view', async () => {
    await run('clawAI.fixFailedTest', {
      test: { label: 'adds numbers', uri: new editor.FakeUri('/repo/tests/sum.test.ts') },
      message: {
        message: { value: 'not equal' },
        expectedOutput: '3',
        actualOutput: '2',
        location: {
          uri: new editor.FakeUri('/repo/tests/sum.test.ts'),
          range: { start: { line: 11 } },
        },
      },
    });

    expect(opened()).toMatchObject({ path: 'tests/sum.test.ts', range: { startLine: 12 } });
    expect(opened()?.message).toContain('adds numbers');
    expect(opened()?.message).toContain('Expected: 3');
  });

  it('uses the test itself when the assertion failed outside the workspace', async () => {
    await run('clawAI.fixFailedTest', {
      test: {
        label: 'adds',
        uri: new editor.FakeUri('/repo/tests/sum.test.ts'),
        range: { start: { line: 4 } },
      },
      message: {
        message: 'boom',
        location: { uri: new editor.FakeUri('/usr/lib/x.js'), range: { start: { line: 1 } } },
      },
    });

    expect(opened()).toMatchObject({ path: 'tests/sum.test.ts', range: { startLine: 5 } });
  });

  it('opens a run from the last command of the active terminal', async () => {
    editor.window.activeTerminal = { name: 'bash' };
    editor.capture.mockReturnValue({
      terminalName: 'bash',
      command: 'npm test',
      output: 'FAIL tests/sum.test.ts:12:5\nexpected 2 to be 3',
    });

    await run('clawAI.fixTerminalFailure');

    expect(opened()).toMatchObject({ path: 'tests/sum.test.ts', range: { startLine: 12 } });
    expect(opened()?.message).toContain('npm test');
  });

  it('never looks at a path outside the folder that the output names', async () => {
    editor.window.activeTerminal = { name: 'bash' };
    editor.capture.mockReturnValue({
      terminalName: 'bash',
      output: 'FAIL //evil.example/share/a.test.ts:1:1 /etc/other.test.ts:2',
    });

    await run('clawAI.fixTerminalFailure');

    expect(editor.stat).not.toHaveBeenCalled();
    expect(editor.openFixRun).not.toHaveBeenCalled();
    expect(editor.showWarningMessage).toHaveBeenCalledOnce();
  });

  it('skips names that are not files and says so when none is left', async () => {
    editor.stat.mockRejectedValue(new Error('missing'));
    editor.window.activeTerminal = { name: 'bash' };
    editor.capture.mockReturnValue({ terminalName: 'bash', output: 'FAIL a.test.ts:1' });

    await run('clawAI.fixTerminalFailure');

    expect(editor.openFixRun).not.toHaveBeenCalled();
    expect(editor.showWarningMessage).toHaveBeenCalledOnce();
  });

  it('opens a run from text selected in an output channel', async () => {
    editor.window.visibleTextEditors = [
      {
        document: {
          uri: new editor.FakeUri('tests', 'output'),
          getText: () => 'tests/sum.test.ts:7 failed',
        },
        selection: { isEmpty: false },
      },
    ];

    await run('clawAI.fixSelectedOutput');

    expect(opened()).toMatchObject({ path: 'tests/sum.test.ts', range: { startLine: 7 } });
  });

  it('ignores a selection in an ordinary file', async () => {
    editor.window.activeTextEditor = {
      document: { uri: new editor.FakeUri('/repo/a.ts'), getText: () => 'tests/sum.test.ts:7' },
      selection: { isEmpty: false },
    };

    await run('clawAI.fixSelectedOutput');

    expect(editor.openFixRun).not.toHaveBeenCalled();
  });
});
