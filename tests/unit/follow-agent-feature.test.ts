import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const editor = vi.hoisted(() => {
  class Uri {
    constructor(
      readonly scheme: string,
      readonly fsPath: string,
    ) {}
    toString(): string {
      return `${this.scheme}:${this.fsPath}`;
    }
  }
  class Position {
    constructor(
      readonly line: number,
      readonly character: number,
    ) {}
  }
  class Range {
    constructor(
      readonly start: Position,
      readonly end: Position,
    ) {}
  }
  class TabInputWebview {
    readonly viewType = 'chat';
  }
  const state = {
    Uri,
    Position,
    Range,
    TabInputWebview,
    root: new Uri('file', '/work'),
    setting: false as unknown,
    workspaceValue: undefined as unknown,
    trusted: true,
    allowed: true,
    visible: [] as { viewColumn: number | undefined }[],
    activeTab: undefined as { input: unknown } | undefined,
    commands: new Map<string, () => unknown>(),
    select: undefined as ((event: unknown) => void) | undefined,
    activate: undefined as ((value: unknown) => void) | undefined,
    show: vi.fn(),
    shownEditor: { selection: undefined as unknown, revealRange: vi.fn() },
    info: vi.fn(),
    status: { text: '', tooltip: '', command: '', show: vi.fn(), hide: vi.fn(), dispose: vi.fn() },
  };
  return state;
});

vi.mock('vscode', () => {
  const nothing = { dispose: () => undefined };
  return {
    ConfigurationTarget: { Global: 1 },
    Position: editor.Position,
    Range: editor.Range,
    Selection: editor.Range,
    StatusBarAlignment: { Left: 1 },
    TabInputWebview: editor.TabInputWebview,
    TextEditorRevealType: { InCenterIfOutsideViewport: 2 },
    TextEditorSelectionChangeKind: { Keyboard: 1, Mouse: 2, Command: 3 },
    Uri: {
      joinPath: (base: { scheme: string; fsPath: string }, name: string) =>
        new editor.Uri(base.scheme, `${base.fsPath}/${name}`),
    },
    ViewColumn: { Active: -1, Beside: -2 },
    l10n: { t: (message: string) => message },
    commands: {
      registerCommand: (id: string, run: () => unknown) => {
        editor.commands.set(id, run);
        return nothing;
      },
    },
    window: {
      createStatusBarItem: () => editor.status,
      showInformationMessage: editor.info,
      showTextDocument: editor.show,
      tabGroups: {
        get activeTabGroup() {
          return { activeTab: editor.activeTab };
        },
      },
      get visibleTextEditors() {
        return editor.visible;
      },
      onDidChangeTextEditorSelection: (listener: (event: unknown) => void) => {
        editor.select = listener;
        return nothing;
      },
      onDidChangeActiveTextEditor: (listener: (value: unknown) => void) => {
        editor.activate = listener;
        return nothing;
      },
    },
    workspace: {
      get isTrusted() {
        return editor.trusted;
      },
      getWorkspaceFolder: (uri: { fsPath: string }) =>
        uri.fsPath.startsWith('/work/') ? { uri: editor.root } : undefined,
      openTextDocument: async (uri: unknown) => ({
        uri,
        getText: () => 'one\ntwo\nthree\nfour',
      }),
      onDidChangeConfiguration: () => nothing,
      getConfiguration: () => ({
        inspect: () => ({ globalValue: editor.setting, workspaceValue: editor.workspaceValue }),
        update: async (_key: string, value: unknown) => {
          editor.setting = value;
        },
      }),
    },
  };
});

vi.mock('../../src/infrastructure/followed-file-guard', () => ({
  mayFollowFile: async () => editor.allowed,
}));

import { registerFollowAgent } from '../../src/services/features/follow-agent-feature';
import { FOLLOW_INTERVAL_MS } from '../../src/services/follow-agent-service';

import type { FeatureHost } from '../../src/services/feature-host.types';

interface Run {
  runId: string;
  status: string;
  lastSequence: number;
  timeline: { type: string; sequence: number; payload: Record<string, unknown> }[];
}

interface ReadOptions {
  readonly rootKey?: string;
  readonly startLine?: number;
  readonly status?: string;
}

function harness() {
  const runs: Record<string, Run> = {};
  const snapshot = { runtime: { activeRunId: undefined as string | undefined, runs } };
  const listeners = new Set<(value: unknown) => void>();
  const publish = (): void => {
    for (const listener of listeners) listener(snapshot);
  };
  const append = (type: string, payload: Record<string, unknown>): void => {
    const run = runs[snapshot.runtime.activeRunId ?? ''];
    if (run === undefined) throw new Error('Start a run first');
    run.lastSequence += 1;
    run.timeline.push({ type, sequence: run.lastSequence, payload });
    publish();
  };
  const host = {
    logger: { warn: vi.fn() },
    state: {
      snapshot,
      subscribe: (listener: (value: unknown) => void) => {
        listeners.add(listener);
        listener(snapshot);
        return () => listeners.delete(listener);
      },
    },
    studio: {
      files: {
        workspaceRootUri: (rootKey: string) =>
          rootKey === 'output-1' ? new editor.Uri('file', '/elsewhere') : editor.root,
      },
    },
  } as unknown as FeatureHost;
  const disposables = registerFollowAgent(host);
  let calls = 0;
  return {
    disposables,
    listeners,
    start: (runId: string) => {
      runs[runId] = { runId, status: 'running', lastSequence: 0, timeline: [] };
      snapshot.runtime.activeRunId = runId;
      publish();
    },
    end: (runId: string) => {
      const run = runs[runId];
      if (run !== undefined) run.status = 'completed';
      publish();
    },
    read: (path: string, options: ReadOptions = {}) => {
      calls += 1;
      const invocationId = `invocation-${String(calls)}`;
      const { rootKey = 'workspace-1', startLine, status = 'succeeded' } = options;
      append('tool.requested', {
        invocationId,
        invocation: {
          toolName: 'workspace.files',
          operation: 'read',
          arguments: { rootKey, path, ...(startLine === undefined ? {} : { startLine }) },
        },
      });
      append('tool.completed', { invocationId, status });
    },
  };
}

const settle = (): Promise<unknown> => vi.advanceTimersByTimeAsync(FOLLOW_INTERVAL_MS);

function shownPaths(): string[] {
  return editor.show.mock.calls.map(
    ([document]) => (document as { uri: { fsPath: string } }).uri.fsPath,
  );
}

function selection(kind: number, viewColumn?: number): void {
  editor.select?.({ kind, textEditor: { viewColumn } });
}

function activate(path: string): void {
  editor.activate?.({ viewColumn: 1, document: { uri: new editor.Uri('file', path) } });
}

describe('registerFollowAgent', () => {
  let disposables: readonly { dispose(): unknown }[] = [];

  function begin() {
    const started = harness();
    disposables = started.disposables;
    return started;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    editor.show.mockImplementation(async () => editor.shownEditor);
    editor.setting = true;
    editor.workspaceValue = undefined;
    editor.trusted = true;
    editor.allowed = true;
    editor.visible = [];
    editor.activeTab = undefined;
    editor.shownEditor.selection = undefined;
  });

  afterEach(() => {
    for (const disposable of disposables) disposable.dispose();
    vi.useRealTimers();
  });

  it('opens a read file at its line, in a preview tab, without taking the focus', async () => {
    const { read, start } = begin();
    start('run-1');
    read('a.ts', { startLine: 3 });
    await settle();

    expect(shownPaths()).toEqual(['/work/a.ts']);
    expect(editor.show.mock.calls[0]?.[1]).toEqual({
      preserveFocus: true,
      preview: true,
      viewColumn: -1,
    });
    expect(editor.shownEditor.selection).toMatchObject({ start: { line: 2 }, end: { line: 2 } });
  });

  it('is off by default and never listens to the workspace settings', async () => {
    editor.setting = undefined;
    editor.workspaceValue = true;
    const { read, start } = begin();
    start('run-1');
    read('a.ts');
    await settle();

    expect(editor.show).not.toHaveBeenCalled();
  });

  it('opens only the newest file of a fast series', async () => {
    const { read, start } = begin();
    start('run-1');
    for (const name of ['a.ts', 'b.ts', 'c.ts']) read(name);
    await settle();
    for (const name of ['d.ts', 'e.ts']) read(name);
    await settle();

    expect(shownPaths()).toEqual(['/work/c.ts', '/work/e.ts']);
  });

  it('never opens a refused call, an outside file or one the guard refuses', async () => {
    const { read, start } = begin();
    start('run-1');
    read('a.ts', { status: 'denied' });
    await settle();
    read('b.ts', { rootKey: 'output-1' });
    await settle();
    read('../c.ts');
    await settle();
    editor.allowed = false;
    read('d.ts');
    await settle();

    expect(editor.show).not.toHaveBeenCalled();
  });

  it('does nothing in an untrusted workspace', async () => {
    editor.trusted = false;
    const { read, start } = begin();
    start('run-1');
    read('a.ts');
    await settle();

    expect(editor.show).not.toHaveBeenCalled();
  });

  it.each([1, 2])('stops for the run when the user works in an editor (kind %i)', async (kind) => {
    const { read, start } = begin();
    start('run-1');
    selection(kind, 1);
    read('a.ts');
    await settle();
    expect(editor.show).not.toHaveBeenCalled();
    expect(editor.status.text).toContain('Following paused');

    start('run-2');
    read('b.ts');
    await settle();
    expect(shownPaths()).toEqual(['/work/b.ts']);
  });

  it('is not stopped by its own cursor, by its own tab or by the output panel', async () => {
    const { read, start } = begin();
    start('run-1');
    read('a.ts');
    await settle();
    selection(3, 1);
    selection(2);
    activate('/work/a.ts');
    editor.activate?.(undefined);
    read('b.ts');
    await settle();

    expect(shownPaths()).toEqual(['/work/a.ts', '/work/b.ts']);
  });

  it('stops when the user switches to another file, and the toggle follows again', async () => {
    const { read, start } = begin();
    start('run-1');
    activate('/work/mine.ts');
    read('a.ts');
    await settle();
    expect(editor.show).not.toHaveBeenCalled();

    await editor.commands.get('clawAI.followAgent.toggle')?.();
    await settle();
    expect(shownPaths()).toEqual(['/work/a.ts']);
    expect(editor.setting).toBe(true);
  });

  it('turns the user setting on and off with the toggle', async () => {
    editor.setting = undefined;
    begin();
    const toggle = editor.commands.get('clawAI.followAgent.toggle');

    await toggle?.();
    expect(editor.setting).toBe(true);
    await toggle?.();
    expect(editor.setting).toBe(false);
  });

  it('does not cover a chat that lives in an editor tab', async () => {
    editor.activeTab = { input: new editor.TabInputWebview() };
    const { read, start } = begin();
    start('run-1');
    read('a.ts');
    await settle();
    editor.visible = [{ viewColumn: 2 }];
    read('b.ts');
    await settle();

    expect(editor.show.mock.calls.map((call) => call[1].viewColumn)).toEqual([-2, 2]);
  });

  it('goes on after a file that would not open', async () => {
    editor.show.mockRejectedValueOnce(new Error('closed'));
    const { read, start } = begin();
    start('run-1');
    read('a.ts');
    await settle();
    read('b.ts');
    await settle();

    expect(shownPaths()).toEqual(['/work/a.ts', '/work/b.ts']);
  });

  it('stops with the run and when disposed', async () => {
    const { end, listeners, read, start } = begin();
    start('run-1');
    read('a.ts');
    end('run-1');
    await settle();
    expect(editor.show).not.toHaveBeenCalled();
    expect(editor.status.hide).toHaveBeenCalled();

    for (const disposable of disposables) disposable.dispose();
    expect(listeners.size).toBe(0);
  });
});
