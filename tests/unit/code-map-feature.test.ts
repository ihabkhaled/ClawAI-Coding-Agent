import { beforeEach, describe, expect, it, vi } from 'vitest';

const shown = vi.hoisted(() => ({ show: vi.fn(), dispose: vi.fn() }));
const drawn = vi.hoisted(() => ({ draw: vi.fn() }));
const state = vi.hoisted(() => ({ trusted: true }));
const handlers = vi.hoisted(() => ({ run: undefined as undefined | (() => Promise<void>) }));
const window = vi.hoisted(() => ({
  info: vi.fn(),
  input: vi.fn(),
  showDocument: vi.fn(),
}));
const workspace = vi.hoisted(() => ({ open: vi.fn(), find: vi.fn() }));

// These tests use made-up folders; the private-file lists have their own tests.
vi.mock('../../src/infrastructure/vscode-private-files', () => ({
  editorPrivateGuard: () => ({ exclusionOf: () => undefined, assertAllowed: () => undefined }),
}));

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...values: string[]) =>
      message.replaceAll(/\{(\d+)\}/gu, (_all, index: string) => values[Number(index)] ?? ''),
  },
  env: { language: 'en' },
  RelativePattern: class RelativePattern {
    constructor(
      readonly base: unknown,
      readonly pattern: string,
    ) {}
  },
  Uri: {
    joinPath: (base: { path: string }, ...parts: string[]) => ({
      path: [base.path, ...parts].join('/'),
    }),
  },
  window: {
    showInformationMessage: window.info,
    showInputBox: window.input,
    showTextDocument: window.showDocument,
  },
  workspace: {
    get isTrusted() {
      return state.trusted;
    },
    openTextDocument: workspace.open,
    findFiles: workspace.find,
  },
  commands: {
    registerCommand: (_id: string, run: () => Promise<void>) => {
      handlers.run = run;
      return { dispose: vi.fn() };
    },
  },
}));
vi.mock('../../src/services/cancellable-progress', () => ({
  withCancellableProgress: async (
    _title: string,
    work: (signal: AbortSignal, report: (message: string) => void) => Promise<unknown>,
  ) => work(new AbortController().signal, vi.fn()),
}));
vi.mock('../../src/services/command-failure-notice', () => ({
  withFailureNotice: async (run: () => Promise<void>) => run(),
}));
vi.mock('../../src/services/checked-files', () => ({
  CheckedFiles: { open: async () => ({ folder: { path: '/w' } }) },
}));
vi.mock('../../src/services/code-page-panels', () => ({
  CodePagePanels: class CodePagePanels {
    show = shown.show;
    dispose = shown.dispose;
  },
}));
vi.mock('../../src/services/code-map-service', () => ({ drawCodeMap: drawn.draw }));

import { registerCodeMap } from '../../src/services/features/code-map-feature';

import type { CodePageContent } from '../../src/services/code-page-panels.types';
import type { FeatureHost } from '../../src/services/feature-host.types';

const sentUri = { path: '/w/src/auth.ts' };
const result = {
  map: {
    title: 'Sign in',
    dropped: 2,
    steps: [
      { title: 'Form', detail: 'Submitted.', path: 'src/ui/login.ts', line: 12 },
      { title: 'Check', detail: '', path: 'src/auth.ts', line: 40 },
    ],
    arrows: [{ from: 0, to: 1, label: 'posts' }],
  },
  sent: [{ path: 'src/auth.ts', uri: sentUri, lines: [] }],
};

const host = {
  models: { ask: vi.fn() },
  workspaceScope: { owns: () => true, relativePath: (uri: { path: string }) => uri.path },
} as unknown as FeatureHost;

async function run(): Promise<CodePageContent | undefined> {
  registerCodeMap(host);
  await handlers.run?.();
  return shown.show.mock.calls[0]?.[0] as CodePageContent | undefined;
}

describe('code map command', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.trusted = true;
    handlers.run = undefined;
    window.input.mockResolvedValue('  How does sign-in work?  ');
    drawn.draw.mockResolvedValue(result);
  });

  it('shows the steps in order, each opening its own line, then the files that were sent', async () => {
    const content = await run();
    expect(drawn.draw.mock.calls[0]?.[1]).toBe('How does sign-in work?');
    expect(content?.page.sections[0]).toMatchObject({ ordered: true });
    expect(content?.page.sections[0]?.items.map(({ text }) => text)).toEqual(['Form', 'Check']);
    expect(content?.page.sections[0]?.items[0]).toMatchObject({
      detail: 'Submitted. Next: 2 (posts)',
      links: [{ index: 0, label: 'src/ui/login.ts:12' }],
    });
    expect(content?.page.picture?.boxes).toHaveLength(2);
  });

  it('points each link at the same position in the list of places to open', async () => {
    const content = await run();
    expect(content?.targets).toEqual([
      { uri: { path: '/w/src/ui/login.ts' }, line: 12 },
      { uri: { path: '/w/src/auth.ts' }, line: 40 },
      { uri: sentUri, line: 1 },
    ]);
    expect(content?.page.sections[1]?.items[0]?.links).toEqual([
      { index: 2, label: 'src/auth.ts' },
    ]);
  });

  it('says how many steps were left out', async () => {
    const content = await run();
    expect(content?.page.notes.join(' ')).toContain('2 step(s) were left out');
  });

  it('opens the map as an unsaved Markdown or SVG document', async () => {
    window.showDocument.mockResolvedValue(undefined);
    workspace.open.mockResolvedValue({});
    const content = await run();
    await content?.actions[0]?.run();
    await content?.actions[1]?.run();
    expect(workspace.open.mock.calls[0]?.[0]).toMatchObject({ language: 'markdown' });
    expect(workspace.open.mock.calls[1]?.[0]).toMatchObject({ language: 'xml' });
    expect(workspace.open.mock.calls[1]?.[0].content).toContain('<svg');
  });

  it('draws nothing in an untrusted workspace', async () => {
    state.trusted = false;
    await run();
    expect(window.info).toHaveBeenCalledWith('A code map needs a trusted workspace.');
    expect(window.input).not.toHaveBeenCalled();
    expect(drawn.draw).not.toHaveBeenCalled();
  });

  it('does not ask a model for an empty or cancelled question', async () => {
    window.input.mockResolvedValue('   ');
    await run();
    window.input.mockResolvedValue(undefined);
    await handlers.run?.();
    expect(drawn.draw).not.toHaveBeenCalled();
    expect(shown.show).not.toHaveBeenCalled();
  });

  it('rejects a question that is too long before it is sent', async () => {
    window.input.mockResolvedValue(undefined);
    await run();
    const options = window.input.mock.calls[0]?.[0] as {
      validateInput: (value: string) => string | undefined;
    };
    expect(options.validateInput('short')).toBeUndefined();
    expect(options.validateInput('x'.repeat(501))).toContain('500');
  });

  it('lists only files in the selected folder for the model to choose from', async () => {
    workspace.find.mockResolvedValue([{ path: '/w/a.ts' }, { path: '/other/b.ts' }]);
    const scoped = {
      ...host,
      workspaceScope: {
        owns: (uri: { path: string }) => uri.path.startsWith('/w/'),
        relativePath: (uri: { path: string }) => uri.path.slice(3),
      },
    } as unknown as FeatureHost;
    registerCodeMap(scoped);
    await handlers.run?.();
    const ports = drawn.draw.mock.calls[0]?.[0] as { listFiles: () => Promise<readonly string[]> };
    expect(await ports.listFiles()).toEqual(['a.ts']);
  });

  it('passes the failure on so the user sees why there is no map', async () => {
    drawn.draw.mockRejectedValue(new Error('No file in this folder may be read for a code map.'));
    registerCodeMap(host);
    await expect(handlers.run?.()).rejects.toThrow(/No file in this folder/u);
    expect(shown.show).not.toHaveBeenCalled();
  });
});
