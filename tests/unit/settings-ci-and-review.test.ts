import { beforeEach, describe, expect, it, vi } from 'vitest';

const editor = vi.hoisted(() => ({
  layers: new Map<string, unknown>(),
  workspaceValue: undefined as number | boolean | undefined,
  commands: new Map<string, () => unknown>(),
  warn: vi.fn(),
  info: vi.fn(),
  input: vi.fn(),
  execute: vi.fn(),
  gh: vi.fn(),
  delays: [] as number[],
  callbacks: [] as (() => void)[],
}));

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...args: string[]) =>
      message.replace(/\{(\d)\}/gu, (_match, index: string) => args[Number(index)] ?? ''),
  },
  ConfigurationTarget: { Global: 1 },
  Uri: { file: (path: string) => ({ scheme: 'file', fsPath: path }) },
  ProgressLocation: { Notification: 15 },
  StatusBarAlignment: { Left: 1 },
  commands: {
    registerCommand: (id: string, handler: () => unknown) => {
      editor.commands.set(id, handler);
      return { dispose: () => undefined };
    },
    executeCommand: editor.execute,
  },
  window: {
    showInformationMessage: editor.info,
    showWarningMessage: editor.warn,
    showErrorMessage: vi.fn(),
    showInputBox: editor.input,
    showQuickPick: vi.fn(),
    createStatusBarItem: () => ({ text: '', show: vi.fn(), dispose: vi.fn() }),
    withProgress: (_options: unknown, task: (progress: unknown, token: unknown) => unknown) =>
      task({ report: () => undefined }, { onCancellationRequested: () => undefined }),
  },
  workspace: {
    get isTrusted() {
      return true;
    },
    workspaceFolders: [{ uri: { fsPath: '/work', toString: () => 'file:///work' } }],
    getConfiguration: () => ({
      update: vi.fn(),
      inspect: (key: string) => ({
        globalValue: editor.layers.get(key),
        workspaceValue: editor.workspaceValue,
      }),
    }),
    onDidChangeConfiguration: () => ({ dispose: () => undefined }),
  },
}));
vi.mock('../../src/infrastructure/schedule-store', () => ({
  nodeTimers: {
    set: (callback: () => void, ms: number) => {
      editor.delays.push(ms);
      editor.callbacks.push(callback);
      return editor.delays.length;
    },
    clear: () => undefined,
  },
}));
vi.mock('../../src/infrastructure/vscode-private-files', () => ({
  editorPrivateGuard: () => ({ exclusionOf: () => undefined }),
}));
vi.mock('../../src/services/pull-request-command', () => ({ runPullRequestCommand: editor.gh }));
vi.mock('../../src/services/ci-watch-source', () => ({
  GhCiWatchSource: class {
    head = vi.fn(async () => ({ branch: 'feat/x', commit: 'a'.repeat(40), open: true }));
    checks = vi.fn(async () => ({ checks: [], complete: false }));
    logs = vi.fn();
    checkout = vi.fn();
    changes = vi.fn();
  },
}));

import { workspaceFolderKey } from '../../src/core/workspace-scope';
import { registerCiWatch } from '../../src/services/features/ci-watch-feature';
import { registerPullRequestReview } from '../../src/services/features/pull-request-review-feature';

import type { FeatureHost } from '../../src/services/feature-host.types';

const COMMIT = 'b'.repeat(40);

function set(values: Record<string, unknown>, workspace?: number | boolean): void {
  editor.layers = new Map(Object.entries({ 'ciWatch.enabled': true, ...values }));
  editor.workspaceValue = workspace;
}

beforeEach(() => {
  vi.clearAllMocks();
  editor.commands.clear();
  editor.delays.length = 0;
  editor.callbacks.length = 0;
  editor.input.mockResolvedValue('7');
  editor.warn.mockResolvedValue(undefined);
  set({});
});

describe('ciWatch.maxAttempts and ciWatch.timeLimitMinutes', () => {
  /** What the person is told the watch may spend, which is also what the watch is given. */
  const promise = async (): Promise<string> => {
    const host = {
      state: {
        snapshot: { connected: true, runtime: { protocolSelection: { mode: 'runtime-v2' } } },
      },
      workspaceScope: { selectedFolderPath: () => '/repo' },
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
      coordinator: { runAgent: vi.fn(), cancel: vi.fn() },
      studio: {
        policy: { holdRules: vi.fn(() => vi.fn()) },
        files: { workspaceRootUri: () => ({ fsPath: '/repo' }) },
        pullRequests: { monitor: { bindTakeover: vi.fn() } },
      },
    };
    registerCiWatch(host as unknown as FeatureHost);
    editor.warn.mockClear();
    await editor.commands.get('clawAI.ciWatch.start')?.();
    const options = editor.warn.mock.calls[0]?.[1] as { detail: string } | undefined;
    editor.commands.get('clawAI.ciWatch.stop')?.();
    return options?.detail ?? '';
  };

  it('are 3 fix runs and 120 minutes by default', async () => {
    expect(await promise()).toContain('up to 3 fix runs within 120 minutes');
  });

  it('change what the watch is allowed to spend', async () => {
    set({ 'ciWatch.maxAttempts': 5, 'ciWatch.timeLimitMinutes': 30 });
    expect(await promise()).toContain('up to 5 fix runs within 30 minutes');
  });

  it('accept both ends of the declared range', async () => {
    set({ 'ciWatch.maxAttempts': 10, 'ciWatch.timeLimitMinutes': 720 });
    expect(await promise()).toContain('up to 10 fix runs within 720 minutes');
    set({ 'ciWatch.maxAttempts': 1, 'ciWatch.timeLimitMinutes': 5 });
    expect(await promise()).toContain('up to 1 fix runs within 5 minutes');
  });

  it.each([[0], [-1], [11], [2.5], ['5'], [Number.NaN], [null], ['']])(
    'fall back to 3 runs for the bad count %j',
    async (value) => {
      set({ 'ciWatch.maxAttempts': value });
      expect(await promise()).toContain('up to 3 fix runs');
    },
  );

  it.each([[0], [4], [721], [30.5], ['60'], [Number.NaN], [-10], [Number.POSITIVE_INFINITY]])(
    'fall back to 120 minutes for the bad limit %j',
    async (value) => {
      set({ 'ciWatch.timeLimitMinutes': value });
      expect(await promise()).toContain('within 120 minutes');
    },
  );

  it('cannot be changed by the repository', async () => {
    set({}, 10);
    expect(await promise()).toContain('up to 3 fix runs within 120 minutes');
  });
});

describe('pullRequestReview.intervalMinutes and pullRequestReview.autoStart', () => {
  const answer = (args: readonly string[]): string => {
    if (args[1] === 'list') {
      return args.includes('review-requested:@me')
        ? JSON.stringify([{ number: 7, title: 'Add', headRefOid: COMMIT, isDraft: false }])
        : '[]';
    }
    if (args[1] === 'diff') {
      return 'diff --git a/a.ts b/a.ts\n+++ b/a.ts\n@@ -0,0 +1 @@\n+const a = 1 / 0;';
    }
    return JSON.stringify({ number: 7, title: 'Add', url: '', state: 'OPEN', headRefOid: COMMIT });
  };

  const ask = vi.fn(async () => '[]');

  const watch = async (): Promise<void> => {
    editor.gh.mockImplementation(async (_program: string, args: readonly string[]) => ({
      exitCode: 0,
      stdout: answer(args),
      stderr: '',
      truncated: false,
      timedOut: false,
      cancelled: false,
    }));
    const host = {
      context: {
        workspaceState: { get: () => undefined, update: async () => undefined },
        globalState: { get: () => undefined, update: async () => undefined },
      },
      state: { snapshot: { connected: true } },
      logger: { error: vi.fn() },
      workspaceScope: {
        snapshot: () => ({ selectedFolderKey: workspaceFolderKey('file:///work') }),
      },
      models: { ask },
      studio: {
        epochs: { account: 1, workspace: 1, target: 1, policy: 1 },
        stores: { findings: { record: vi.fn(), discard: vi.fn() } },
        pullRequests: { service: { checks: vi.fn() } },
      },
    };
    registerPullRequestReview(host as unknown as FeatureHost);
    // The first check, then the wait that follows it.
    editor.callbacks[0]?.();
    await vi.waitFor(() => {
      expect(editor.delays.length).toBeGreaterThanOrEqual(2);
    });
  };

  const gap = async (): Promise<number> => {
    await watch();
    return editor.delays[1] ?? Number.NaN;
  };

  it('waits 15 minutes between checks by default', async () => {
    set({ 'pullRequestReview.enabled': true });
    expect(await gap()).toBe(15 * 60_000);
  });

  it('waits as long as the user says, inside 5 to 240 minutes', async () => {
    set({ 'pullRequestReview.enabled': true, 'pullRequestReview.intervalMinutes': 45 });
    expect(await gap()).toBe(45 * 60_000);
    editor.delays.length = 0;
    editor.callbacks.length = 0;
    set({ 'pullRequestReview.enabled': true, 'pullRequestReview.intervalMinutes': 240 });
    expect(await gap()).toBe(240 * 60_000);
  });

  it.each([[0], [4], [241], [-15], ['30'], [Number.NaN], [null], ['']])(
    'goes back to 15 minutes for the bad value %j',
    async (value) => {
      set({ 'pullRequestReview.enabled': true, 'pullRequestReview.intervalMinutes': value });
      expect(await gap()).toBe(15 * 60_000);
    },
  );

  it('ignores a repository value', async () => {
    set({ 'pullRequestReview.enabled': true }, 5);
    expect(await gap()).toBe(15 * 60_000);
  });

  it('starts no review by itself unless autoStart is true, and then asks the model', async () => {
    ask.mockClear();
    set({ 'pullRequestReview.enabled': true });
    await watch();
    await vi.waitFor(() => {
      expect(editor.info).toHaveBeenCalled();
    });
    expect(editor.info.mock.calls[0]?.[1]).toBe('Review');
    expect(ask).not.toHaveBeenCalled();

    editor.info.mockClear();
    editor.delays.length = 0;
    editor.callbacks.length = 0;
    editor.gh.mockReset();
    set({ 'pullRequestReview.enabled': true, 'pullRequestReview.autoStart': true });
    await watch();
    await vi.waitFor(() => {
      expect(ask).toHaveBeenCalled();
    });
  });

  it.each([['true'], [1], [null], ['yes']])('autoStart %j is off', async (value) => {
    ask.mockClear();
    set({ 'pullRequestReview.enabled': true, 'pullRequestReview.autoStart': value });
    await watch();
    expect(ask).not.toHaveBeenCalled();
  });

  it('autoStart set only by the repository is off', async () => {
    ask.mockClear();
    set({ 'pullRequestReview.enabled': true }, true);
    await watch();
    expect(ask).not.toHaveBeenCalled();
  });
});
