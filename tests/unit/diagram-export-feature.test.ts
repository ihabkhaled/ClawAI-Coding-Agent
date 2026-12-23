import { beforeEach, describe, expect, it, vi } from 'vitest';

const host = vi.hoisted(() => {
  class Uri {
    constructor(readonly path: string) {}
    toString(): string {
      return `file://${this.path}`;
    }
    static joinPath(base: Uri, name: string): Uri {
      return new Uri(`${base.path}/${name}`);
    }
  }
  return {
    Uri,
    commands: new Map<string, (target?: unknown) => Promise<void>>(),
    executeCommand: vi.fn(),
    clipboard: vi.fn(),
    findFiles: vi.fn(),
    stat: vi.fn(),
    workspace: { isTrusted: true },
    window: {
      activeTextEditor: undefined as
        | { document: { uri: unknown; getText: () => string }; selection: { isEmpty: boolean } }
        | undefined,
      showInformationMessage: vi.fn(),
      showWarningMessage: vi.fn(),
      showErrorMessage: vi.fn(),
      showQuickPick: vi.fn(),
      showInputBox: vi.fn(),
      withProgress: vi.fn(),
    },
  };
});

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...args: string[]) =>
      message.replace(/\{(\d)\}/gu, (_match, index: string) => args[Number(index)] ?? ''),
  },
  Uri: host.Uri,
  FileType: { File: 1, Directory: 2 },
  ProgressLocation: { Notification: 15 },
  RelativePattern: class {
    constructor(
      readonly base: unknown,
      readonly pattern: string,
    ) {}
  },
  commands: {
    registerCommand: (id: string, run: () => Promise<void>) => {
      host.commands.set(id, run);
      return { dispose: vi.fn() };
    },
    executeCommand: host.executeCommand,
  },
  env: { clipboard: { readText: host.clipboard } },
  window: host.window,
  workspace: {
    get isTrusted() {
      return host.workspace.isTrusted;
    },
    fs: { stat: host.stat },
    findFiles: host.findFiles,
  },
}));

const { registerDiagramExport } =
  await import('../../src/services/features/diagram-export-feature');

import type { FeatureHost } from '../../src/services/feature-host.types';

const FLOW = 'flowchart TD\n  a --> b';
const ANSWER = JSON.stringify({
  nodes: [{ id: 'a' }, { id: 'b' }],
  edges: [{ from: 'a', to: 'b' }],
});

function setup(files: Readonly<Record<string, string>> = {}) {
  const parts = {
    ask: vi.fn(async (_request: { prompt: string }) => ANSWER),
    previewAndApply: vi.fn(async (_plan: unknown) => ({ applied: true, previews: [] })),
  };
  registerDiagramExport({
    studio: {
      files: {
        uriFor: async (_root: string, path: string) => new host.Uri(`/ws/${path}`),
        snapshot: async ({ path }: { path: string }) => {
          const text = files[path];
          return text === undefined ? { kind: 'missing' } : { kind: 'file', text };
        },
      },
    },
    models: { ask: parts.ask },
    safeEdits: { previewAndApply: parts.previewAndApply },
    configuration: { read: () => ({ exclude: ['**/dist/**'] }) },
    workspaceScope: {
      selectedFolder: () => ({ uri: new host.Uri('/ws') }),
      relativePath: (uri: { path: string }) => {
        if (!uri.path.startsWith('/ws')) throw new Error('outside');
        return uri.path.slice('/ws/'.length);
      },
    },
    logger: { warn: vi.fn() },
  } as unknown as FeatureHost);
  return parts;
}

function openEditor(path: string, text: string): void {
  host.window.activeTextEditor = {
    document: { uri: new host.Uri(path), getText: () => text },
    selection: { isEmpty: true },
  };
}

const run = (command: string, target?: unknown) => host.commands.get(command)?.(target);

beforeEach(() => {
  vi.resetAllMocks();
  host.commands.clear();
  host.workspace.isTrusted = true;
  host.window.activeTextEditor = undefined;
  host.clipboard.mockResolvedValue('');
  host.findFiles.mockResolvedValue([]);
  host.stat.mockResolvedValue({ type: 1, size: 100 });
  host.window.showQuickPick.mockImplementation(async (items: readonly { label: string }[]) =>
    items.find((item) => item.label === 'Excalidraw' || item.label === 'Diagram 2'),
  );
  host.window.showInputBox.mockImplementation(async ({ value }: { value: string }) => value);
  host.window.withProgress.mockImplementation(
    async (_options: unknown, task: (progress: unknown, token: unknown) => Promise<unknown>) =>
      task(
        { report: vi.fn() },
        {
          isCancellationRequested: false,
          onCancellationRequested: () => ({ dispose: vi.fn() }),
        },
      ),
  );
});

describe('Save diagram as', () => {
  it('converts the open Mermaid file through the reviewed edit path', async () => {
    const parts = setup();
    openEditor('/ws/flow.mmd', FLOW);

    await run('clawAI.saveDiagramAs');

    expect(parts.previewAndApply).toHaveBeenCalledWith({
      summary: 'Save a diagram as flow.excalidraw',
      files: [
        {
          path: 'flow.excalidraw',
          operation: 'create',
          content: expect.stringContaining('"type": "excalidraw"') as string,
        },
      ],
    });
    expect(parts.ask).not.toHaveBeenCalled();
  });

  it('lets the person choose between several, and falls back to the clipboard', async () => {
    const parts = setup();
    const second = 'flowchart TD\n  only --> second';
    host.clipboard.mockResolvedValue(
      `\`\`\`mermaid\n${FLOW}\n\`\`\`\n\n\`\`\`mermaid\n${second}\n\`\`\`\n`,
    );

    await run('clawAI.saveDiagramAs');

    expect(JSON.stringify(parts.previewAndApply.mock.calls[0]?.[0])).toContain('second');
  });

  it('refuses an unsafe name or the wrong ending in the input box', async () => {
    const parts = setup();
    openEditor('/ws/flow.mmd', FLOW);
    const problems: unknown[] = [];
    host.window.showInputBox.mockImplementation(
      async ({ validateInput }: { validateInput: (value: string) => unknown }) => {
        for (const name of ['../a.excalidraw', '/a.excalidraw', 'a.svg', 'docs/a.excalidraw']) {
          problems.push(validateInput(name));
        }
        return undefined;
      },
    );

    await run('clawAI.saveDiagramAs');

    expect(problems.map((problem) => problem === undefined)).toEqual([false, false, false, true]);
    expect(parts.previewAndApply).not.toHaveBeenCalled();
  });

  it('says why when there is no diagram or it cannot be converted', async () => {
    const parts = setup();
    await run('clawAI.saveDiagramAs');
    expect(host.window.showInformationMessage.mock.calls[0]?.[0]).toContain('No Mermaid diagram');

    openEditor('/ws/flow.mmd', 'sequenceDiagram\n  A->>B: hi');
    await run('clawAI.saveDiagramAs');
    expect(host.window.showErrorMessage.mock.calls[0]?.[0]).toContain('cannot be converted');
    expect(parts.previewAndApply).not.toHaveBeenCalled();
  });
});

describe('Draw a diagram', () => {
  it('draws a folder from its import lines only, without excluded or secret files', async () => {
    const parts = setup({
      '.clawai/ignore': '# mine\nsrc/private/**\n',
      'src/a.ts': "import b from './b';\nconst hidden = 1;",
      'src/private/p.ts': "import x from 'x';",
      'src/dist/d.ts': "import y from 'y';",
      'src/.env': 'A=1',
    });
    host.stat.mockImplementation(async (uri: { path: string }) => ({
      type: uri.path === '/ws/src' ? 2 : 1,
      size: 100,
    }));
    host.findFiles.mockResolvedValue(
      ['src/a.ts', 'src/private/p.ts', 'src/dist/d.ts', 'src/.env'].map(
        (path) => new host.Uri(`/ws/${path}`),
      ),
    );

    await run('clawAI.drawDiagram', new host.Uri('/ws/src'));

    const prompt = parts.ask.mock.calls[0]?.[0].prompt ?? '';
    expect(prompt).toContain('src/a.ts');
    expect(prompt).toContain("import b from './b';");
    for (const secret of ['hidden', 'private', 'dist/', '.env']) {
      expect(prompt).not.toContain(secret);
    }
    expect(parts.previewAndApply).toHaveBeenCalledOnce();
  });

  it('writes nothing when the answer is not a diagram', async () => {
    const parts = setup({ 'a.ts': 'const a = 1;' });
    parts.ask.mockResolvedValue('Sure! Here is a diagram.');

    await run('clawAI.drawDiagram', new host.Uri('/ws/a.ts'));

    expect(host.window.showErrorMessage.mock.calls[0]?.[0]).toContain('usable diagram');
    expect(parts.previewAndApply).not.toHaveBeenCalled();
  });

  it('asks no model about a secret file or one outside the folder', async () => {
    const parts = setup({ '.env': 'A=1' });

    await run('clawAI.drawDiagram', new host.Uri('/ws/.env'));
    await run('clawAI.drawDiagram', new host.Uri('/other/a.ts'));

    expect(parts.ask).not.toHaveBeenCalled();
  });

  it('does nothing in an untrusted workspace', async () => {
    const parts = setup({ 'a.ts': 'const a = 1;' });
    host.workspace.isTrusted = false;

    await run('clawAI.drawDiagram', new host.Uri('/ws/a.ts'));
    await run('clawAI.saveDiagramAs');

    expect(parts.ask).not.toHaveBeenCalled();
    expect(host.clipboard).not.toHaveBeenCalled();
    expect(host.window.showInformationMessage).toHaveBeenCalledWith(
      'Diagrams need a trusted workspace.',
    );
  });
});
