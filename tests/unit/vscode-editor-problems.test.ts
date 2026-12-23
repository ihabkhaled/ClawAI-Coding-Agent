import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const editor = vi.hoisted(() => ({
  documents: [] as { uri: { toString(): string } }[],
  diagnostics: new Map<string, unknown[]>(),
  files: new Map<string, string>(),
  opened: [] as string[],
  outside: false,
  listeners: new Map<string, (event: unknown) => void>(),
}));

vi.mock('node:fs/promises', () => ({
  realpath: vi.fn(async (value: string) =>
    editor.outside && value.endsWith('.ts') ? '/elsewhere/a.ts' : value,
  ),
}));

vi.mock('vscode', () => {
  const uri = (path: string) => ({
    fsPath: path,
    path,
    scheme: 'file',
    toString: () => `file://${path}`,
  });
  const listen = (name: string) => (listener: (event: unknown) => void) => {
    editor.listeners.set(name, listener);
    return { dispose: () => undefined };
  };
  return {
    DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2, Hint: 3 },
    TabInputText: class TabInputText {
      readonly kind = 'text';
    },
    Uri: {
      parse: (value: string) => uri(value.replace(/^file:\/\//u, '')),
      joinPath: (base: { path: string }, ...parts: string[]) =>
        uri([base.path, ...parts].join('/')),
    },
    languages: {
      getDiagnostics: (target: { toString(): string }) =>
        editor.diagnostics.get(target.toString()) ?? [],
      onDidChangeDiagnostics: listen('diagnostics'),
    },
    window: { tabGroups: { all: [] } },
    workspace: {
      get textDocuments() {
        return editor.documents;
      },
      getWorkspaceFolder: (target: { path: string }) =>
        target.path.startsWith('/w/') ? { uri: uri('/w') } : undefined,
      onDidChangeTextDocument: listen('change'),
      onDidCloseTextDocument: listen('close'),
      fs: {
        stat: async (target: { path: string }) => ({
          size: editor.files.get(target.path)?.length ?? 0,
        }),
        readFile: async (target: { path: string }) => {
          const text = editor.files.get(target.path);
          if (text === undefined) throw new Error('missing');
          return new TextEncoder().encode(text);
        },
      },
      openTextDocument: async (target: { path: string }) => {
        editor.opened.push(target.path);
        return openDocument(target.path, editor.files.get(target.path) ?? '');
      },
    },
  };
});

import { MAX_SILENT_WAITS, PROBLEMS_QUIET_MS } from '../../src/infrastructure/after-edit.constants';
import { VscodeEditorProblems } from '../../src/infrastructure/vscode-editor-problems';

interface FakeDocument {
  readonly uri: { toString(): string };
}

function openDocument(path: string, text: string): FakeDocument {
  const lines = text.split('\n');
  const document = {
    uri: { fsPath: path, path, scheme: 'file', toString: () => `file://${path}` },
    languageId: 'typescript',
    lineCount: lines.length,
    lineAt: (line: number) => ({ text: lines[line] ?? '' }),
    getText: () => text,
  };
  editor.documents.push(document);
  return document;
}

const target = { root: 'file:///w', path: 'a.ts', created: false };
const key = 'file:///w/a.ts';
const error = (message: string, line = 0, severity = 0) => ({
  severity,
  message,
  source: 'ts',
  code: { value: 2304, target: undefined },
  range: { start: { line, character: 4 } },
});

function report(...found: unknown[]): void {
  editor.diagnostics.set(key, found);
  editor.listeners.get('diagnostics')?.({ uris: [{ toString: () => key }] });
}

describe('VscodeEditorProblems', () => {
  let problems: VscodeEditorProblems;

  beforeEach(() => {
    vi.useFakeTimers();
    editor.documents.length = 0;
    editor.diagnostics.clear();
    editor.files.clear();
    editor.opened.length = 0;
    editor.outside = false;
    problems = new VscodeEditorProblems();
  });

  afterEach(() => {
    problems.dispose();
    vi.useRealTimers();
  });

  it('waits until the reports stop, and returns errors only', async () => {
    openDocument('/w/a.ts', 'first\n  second');
    const reading = problems.read(target, 4_000);
    await vi.advanceTimersByTimeAsync(300);
    report();
    await vi.advanceTimersByTimeAsync(PROBLEMS_QUIET_MS - 100);
    report(error('no x', 1), error('unused', 0, 1));
    await vi.advanceTimersByTimeAsync(PROBLEMS_QUIET_MS);

    await expect(reading).resolves.toMatchObject({
      checked: true,
      problems: [
        { line: 2, column: 5, source: 'ts', code: '2304', message: 'no x', lineText: '  second' },
      ],
    });
  });

  it('is not checked when nothing reports in time, even with an empty list', async () => {
    openDocument('/w/a.ts', 'text');
    const reading = problems.read(target, 4_000);
    await vi.advanceTimersByTimeAsync(4_000);
    await expect(reading).resolves.toMatchObject({ checked: false, problems: [] });
  });

  it('does not take a report on the old text for one on the new text', async () => {
    const document = openDocument('/w/a.ts', 'text');
    report(error('old'));
    editor.listeners.get('change')?.({ document, contentChanges: [{}] });
    const reading = problems.read(target, 1_000);
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(reading).resolves.toMatchObject({ checked: false });

    report(error('new'));
    editor.listeners.get('change')?.({ document, contentChanges: [] });
    const saved = problems.read(target, 1_000);
    await vi.advanceTimersByTimeAsync(PROBLEMS_QUIET_MS);
    await expect(saved).resolves.toMatchObject({ checked: true, problems: [{ message: 'new' }] });
  });

  it('stops waiting for a kind of file nothing reports on, until something does', async () => {
    openDocument('/w/a.ts', 'text');
    for (let wait = 0; wait < MAX_SILENT_WAITS; wait += 1) {
      const reading = problems.read(target, 1_000);
      await vi.advanceTimersByTimeAsync(1_000);
      await reading;
    }
    await expect(problems.read(target, 1_000)).resolves.toMatchObject({ checked: false });

    report();
    const reading = problems.read(target, 1_000);
    await vi.advanceTimersByTimeAsync(PROBLEMS_QUIET_MS);
    await expect(reading).resolves.toMatchObject({ checked: true });
  });

  it('gives up at once when the run is cancelled', async () => {
    openDocument('/w/a.ts', 'text');
    const controller = new AbortController();
    const reading = problems.read(target, 4_000, controller.signal);
    await vi.advanceTimersByTimeAsync(10);
    controller.abort();
    await expect(reading).resolves.toMatchObject({ checked: false });
  });

  it('opens a closed file in the background, but not one an editor would change', async () => {
    editor.files.set('/w/a.ts', 'text\n');
    const reading = problems.read(target, 100);
    await vi.advanceTimersByTimeAsync(100);
    await reading;
    expect(editor.opened).toEqual(['/w/a.ts']);

    editor.files.set('/w/bom.ts', '\uFEFFtext\n');
    await expect(problems.read({ ...target, path: 'bom.ts' }, 100)).resolves.toEqual({
      checked: false,
      problems: [],
    });
    expect(editor.opened).toEqual(['/w/a.ts']);
  });

  it('never opens a file outside the workspace, or a link that leaves it', async () => {
    editor.files.set('/other/a.ts', 'text');
    editor.files.set('/w/a.ts', 'text');
    await problems.read({ ...target, root: 'file:///other' }, 100);
    editor.outside = true;
    await problems.read(target, 100);
    expect(editor.opened).toEqual([]);
  });
});
