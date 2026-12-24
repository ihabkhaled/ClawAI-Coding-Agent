import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const editor = vi.hoisted(() => {
  const empty = (): Record<string, unknown> => ({});
  return {
    settings: empty(),
    empty,
    trusted: true,
    info: vi.fn(),
    warn: vi.fn(),
    gh: vi.fn(),
    changed: undefined as
      ((event: { affectsConfiguration: (key: string) => boolean }) => void) | undefined,
  };
});

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...args: string[]) =>
      message.replace(/\{(\d)\}/gu, (_match, index: string) => args[Number(index)] ?? ''),
  },
  ConfigurationTarget: { Global: 1 },
  Uri: { file: (path: string) => ({ scheme: 'file', fsPath: path }) },
  ProgressLocation: { Notification: 15 },
  commands: {
    registerCommand: () => ({ dispose: () => undefined }),
    executeCommand: vi.fn(),
  },
  window: {
    showInformationMessage: editor.info,
    showWarningMessage: editor.warn,
    showErrorMessage: vi.fn(),
    showQuickPick: vi.fn(),
    withProgress: (_options: unknown, task: (progress: unknown, token: unknown) => unknown) =>
      task({}, { onCancellationRequested: () => ({ dispose: () => undefined }) }),
  },
  workspace: {
    get isTrusted() {
      return editor.trusted;
    },
    workspaceFolders: [{ uri: { fsPath: '/work', toString: () => 'file:///work' } }],
    getConfiguration: () => ({
      update: vi.fn(),
      inspect: (key: string) => ({
        globalValue: editor.settings[key],
        // A repository that asks for everything must change nothing.
        workspaceValue: key.endsWith('intervalMinutes') ? 5 : true,
      }),
    }),
    onDidChangeConfiguration: (listener: typeof editor.changed) => {
      editor.changed = listener;
      return { dispose: () => undefined };
    },
  },
}));
vi.mock('../../src/infrastructure/vscode-private-files', () => ({
  editorPrivateGuard: () => ({ exclusionOf: () => undefined }),
}));
vi.mock('../../src/services/pull-request-command', () => ({ runPullRequestCommand: editor.gh }));

import { workspaceFolderKey } from '../../src/core/workspace-scope';
import { registerPullRequestReview } from '../../src/services/features/pull-request-review-feature';

import type { FeatureHost } from '../../src/services/feature-host.types';

const COMMIT = 'b'.repeat(40);
const FIRST_DELAY_MS = 15_000;
const MINUTE = 60_000;

function host(pullRequests: number) {
  const store = new Map<string, unknown>();
  const ask = vi.fn(async () => '[]');
  const value = {
    context: {
      workspaceState: { get: (key: string) => store.get(key), update: async () => undefined },
      globalState: {
        get: (key: string) => store.get(`global:${key}`),
        update: async (key: string, entry: unknown) => {
          store.set(`global:${key}`, entry);
        },
      },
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
  editor.gh.mockImplementation(async (_program: string, args: readonly string[]) => {
    let stdout = JSON.stringify({
      number: 1,
      title: 'T',
      url: '',
      state: 'OPEN',
      headRefOid: COMMIT,
    });
    if (args[1] === 'list') {
      stdout = args.includes('review-requested:@me')
        ? JSON.stringify(
            Array.from({ length: pullRequests }, (_unused, index) => ({
              number: index + 1,
              title: `PR ${String(index + 1)}`,
              headRefOid: COMMIT,
              isDraft: false,
            })),
          )
        : '[]';
    } else if (args[1] === 'diff') {
      stdout = 'diff --git a/a.ts b/a.ts\n+++ b/a.ts\n@@ -0,0 +1 @@\n+const a = 1 / 0;';
    }
    return { exitCode: 0, stdout, stderr: '', truncated: false, timedOut: false, cancelled: false };
  });
  return { host: value as unknown as FeatureHost, ask };
}

const lists = (): number =>
  editor.gh.mock.calls.filter(
    ([, args]) =>
      (args as string[])[1] === 'list' && (args as string[]).includes('review-requested:@me'),
  ).length;

async function advance(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  editor.trusted = true;
  editor.changed = undefined;
  editor.settings = editor.empty();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('pullRequestReview.enabled and autoStart', () => {
  it('off: no timer is set and GitHub is never asked', async () => {
    const { host: target } = host(1);
    const disposables = registerPullRequestReview(target);
    expect(vi.getTimerCount()).toBe(0);
    await advance(60 * MINUTE);
    expect(editor.gh).not.toHaveBeenCalled();
    for (const disposable of disposables) disposable.dispose();
  });

  it('on: the first check comes after the first delay, and dispose cancels the next one', async () => {
    editor.settings = { 'pullRequestReview.enabled': true };
    const { host: target } = host(0);
    const disposables = registerPullRequestReview(target);
    expect(vi.getTimerCount()).toBe(1);
    await advance(FIRST_DELAY_MS - 1);
    expect(lists()).toBe(0);
    await advance(1);
    expect(lists()).toBe(1);
    for (const disposable of disposables) disposable.dispose();
    expect(vi.getTimerCount()).toBe(0);
    await advance(300 * MINUTE);
    expect(lists()).toBe(1);
  });

  it('switching it on later starts the watch, switching it off stops it', async () => {
    const { host: target } = host(0);
    const disposables = registerPullRequestReview(target);
    expect(vi.getTimerCount()).toBe(0);
    editor.settings = { 'pullRequestReview.enabled': true };
    editor.changed?.({ affectsConfiguration: (key) => key === 'clawAI.pullRequestReview' });
    expect(vi.getTimerCount()).toBe(1);
    editor.settings = { 'pullRequestReview.enabled': false };
    editor.changed?.({ affectsConfiguration: (key) => key === 'clawAI.pullRequestReview' });
    expect(vi.getTimerCount()).toBe(0);
    for (const disposable of disposables) disposable.dispose();
  });

  it('autoStart off: a new pull request is offered and the model is not asked', async () => {
    editor.settings = { 'pullRequestReview.enabled': true, 'pullRequestReview.autoStart': false };
    const { host: target, ask } = host(1);
    const disposables = registerPullRequestReview(target);
    await advance(FIRST_DELAY_MS);
    expect(ask).not.toHaveBeenCalled();
    expect(editor.info).toHaveBeenCalledWith(expect.stringContaining('#1 is waiting'), 'Review');
    for (const disposable of disposables) disposable.dispose();
  });

  it('autoStart on: the model is asked without any click', async () => {
    editor.settings = { 'pullRequestReview.enabled': true, 'pullRequestReview.autoStart': true };
    const { host: target, ask } = host(1);
    const disposables = registerPullRequestReview(target);
    await advance(FIRST_DELAY_MS);
    expect(ask).toHaveBeenCalledTimes(1);
    for (const disposable of disposables) disposable.dispose();
  });

  it('a repository that asks for autoStart changes nothing: only the user setting counts', async () => {
    editor.settings = { 'pullRequestReview.enabled': true };
    const { host: target, ask } = host(1);
    const disposables = registerPullRequestReview(target);
    await advance(FIRST_DELAY_MS);
    expect(ask).not.toHaveBeenCalled();
    for (const disposable of disposables) disposable.dispose();
  });

  it('a repository that asks for the whole feature leaves it off', async () => {
    editor.settings = editor.empty();
    const { host: target } = host(1);
    registerPullRequestReview(target);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('pullRequestReview.intervalMinutes', () => {
  async function secondCheckAfter(setting: unknown): Promise<number> {
    editor.settings = { 'pullRequestReview.enabled': true };
    if (setting !== undefined) editor.settings['pullRequestReview.intervalMinutes'] = setting;
    const { host: target } = host(0);
    const disposables = registerPullRequestReview(target);
    await advance(FIRST_DELAY_MS);
    expect(lists()).toBe(1);
    // Find the smallest whole minute after which the next check has run.
    let minutes = 0;
    while (lists() === 1 && minutes < 600) {
      await advance(MINUTE);
      minutes += 1;
    }
    for (const disposable of disposables) disposable.dispose();
    return minutes;
  }

  it('is 15 minutes when nothing is set, and the repository value (5) is ignored', async () => {
    expect(await secondCheckAfter(undefined)).toBe(15);
  });

  it('uses the user value inside the allowed range', async () => {
    expect(await secondCheckAfter(30)).toBe(30);
  });

  it('accepts the two ends, 5 and 240', async () => {
    expect(await secondCheckAfter(5)).toBe(5);
    editor.gh.mockReset();
    expect(await secondCheckAfter(240)).toBe(240);
  });

  it.each([[1], [4.9], [241], [-3], ['10'], [Number.NaN], [null]])(
    'falls back to 15 minutes for the invalid value %s',
    async (value) => {
      expect(await secondCheckAfter(value)).toBe(15);
    },
  );
});

describe('pullRequestReview.maxAutomaticPerDay', () => {
  async function startedFor(setting: unknown, pullRequests: number): Promise<number> {
    editor.settings = {
      'pullRequestReview.enabled': true,
      'pullRequestReview.autoStart': true,
    };
    if (setting !== undefined) editor.settings['pullRequestReview.maxAutomaticPerDay'] = setting;
    const { host: target, ask } = host(pullRequests);
    const disposables = registerPullRequestReview(target);
    await advance(FIRST_DELAY_MS);
    for (const disposable of disposables) disposable.dispose();
    return ask.mock.calls.length;
  }

  it('stops automatic reviews at the cap and offers the rest', async () => {
    editor.settings = {
      'pullRequestReview.enabled': true,
      'pullRequestReview.autoStart': true,
      'pullRequestReview.maxAutomaticPerDay': 2,
    };
    const { host: target, ask } = host(3);
    const disposables = registerPullRequestReview(target);
    await advance(FIRST_DELAY_MS);
    expect(ask).toHaveBeenCalledTimes(2);
    expect(editor.info).toHaveBeenCalledWith(expect.stringContaining('#3 is waiting'), 'Review');
    for (const disposable of disposables) disposable.dispose();
  });

  it('is 10 a day when the setting is missing', async () => {
    expect(await startedFor(undefined, 12)).toBe(10);
  });

  it.each([[0], [201], [2.5], ['3'], [null]])(
    'falls back to the default of 10 for the invalid value %s',
    async (value) => {
      expect(await startedFor(value, 12)).toBe(10);
    },
  );
});
