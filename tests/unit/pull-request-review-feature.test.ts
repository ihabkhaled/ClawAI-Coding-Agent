import { beforeEach, describe, expect, it, vi } from 'vitest';

const editor = vi.hoisted(() => {
  const state = {
    settings: {} as Record<string, unknown>,
    trusted: true,
    commands: new Map<string, () => Promise<void>>(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    quickPick: vi.fn(),
    execute: vi.fn(),
    gh: vi.fn(),
    update: vi.fn(),
  };
  return state;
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
    registerCommand: (id: string, handler: () => Promise<void>) => {
      editor.commands.set(id, handler);
      return { dispose: () => editor.commands.delete(id) };
    },
    executeCommand: editor.execute,
  },
  window: {
    showInformationMessage: editor.info,
    showWarningMessage: editor.warn,
    showErrorMessage: editor.error,
    showQuickPick: editor.quickPick,
    withProgress: (_options: unknown, task: (progress: unknown, token: unknown) => unknown) =>
      task({}, { onCancellationRequested: () => ({ dispose: () => undefined }) }),
  },
  workspace: {
    get isTrusted() {
      return editor.trusted;
    },
    workspaceFolders: [{ uri: { fsPath: '/work', toString: () => 'file:///work' } }],
    getConfiguration: () => ({
      update: editor.update,
      inspect: (key: string) => ({
        globalValue: editor.settings[key],
        // A repository asking for the feature must change nothing.
        workspaceValue: true,
      }),
    }),
    onDidChangeConfiguration: () => ({ dispose: () => undefined }),
  },
}));
vi.mock('../../src/infrastructure/vscode-private-files', () => ({
  editorPrivateGuard: () => ({
    exclusionOf: (path: string) => (path.startsWith('private/') ? '.clawai/ignore' : undefined),
  }),
}));
vi.mock('../../src/services/pull-request-command', () => ({ runPullRequestCommand: editor.gh }));

import { workspaceFolderKey } from '../../src/core/workspace-scope';
import { registerPullRequestReview } from '../../src/services/features/pull-request-review-feature';

import type { FeatureHost } from '../../src/services/feature-host.types';

const COMMIT = 'a'.repeat(40);
const POSTED = ['pr', 'review'];

function host() {
  const store = new Map<string, unknown>();
  const record = vi.fn();
  const ask = vi.fn(async () =>
    JSON.stringify([
      {
        title: 'Infinity',
        severity: 'high',
        confidence: 'high',
        path: 'a.ts',
        line: 1,
        code: 'const a = 1 / 0;',
        detail: 'It is Infinity.',
        remediation: 'Do not divide.',
      },
    ]),
  );
  const value = {
    context: {
      workspaceState: {
        get: (key: string) => store.get(key),
        update: async (key: string, entry: unknown) => {
          store.set(key, entry);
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
      stores: { findings: { record, discard: vi.fn() } },
      pullRequests: { service: { checks: vi.fn() } },
    },
  };
  return { host: value as unknown as FeatureHost, record, ask };
}

function answer(args: readonly string[]): string {
  if (args[1] === 'list') {
    return args.includes('review-requested:@me')
      ? JSON.stringify([{ number: 7, title: 'Add', headRefOid: COMMIT, isDraft: false }])
      : '[]';
  }
  if (args[1] === 'diff') {
    return 'diff --git a/a.ts b/a.ts\n+++ b/a.ts\n@@ -0,0 +1 @@\n+const a = 1 / 0;';
  }
  return JSON.stringify({ number: 7, title: 'Add', url: '', state: 'OPEN', headRefOid: COMMIT });
}

async function runCommand(target: FeatureHost): Promise<void> {
  const disposables = registerPullRequestReview(target);
  await editor.commands.get('clawAI.reviewPullRequests')?.();
  for (const disposable of disposables) disposable.dispose();
}

const posts = (): unknown[][] =>
  editor.gh.mock.calls.filter(
    ([, args]) => (args as string[]).slice(0, 2).join() === POSTED.join(),
  );

beforeEach(() => {
  vi.resetAllMocks();
  editor.commands.clear();
  editor.trusted = true;
  editor.settings = { 'pullRequestReview.enabled': true };
  editor.gh.mockImplementation(async (_program: string, args: readonly string[]) => ({
    exitCode: 0,
    stdout: answer(args),
    stderr: '',
    truncated: false,
    timedOut: false,
    cancelled: false,
  }));
  editor.quickPick.mockImplementation(async (items: unknown[]) => items[0]);
});

describe('registerPullRequestReview', () => {
  it('stays off when only the repository asks for it, and writes nothing unless the user says Turn On', async () => {
    editor.settings = {};
    editor.warn.mockResolvedValue(undefined);
    await runCommand(host().host);
    expect(editor.warn).toHaveBeenCalledWith(
      expect.stringContaining('Pull request review is off'),
      expect.objectContaining({ modal: true, detail: expect.stringContaining('plan allowance') }),
      'Turn On',
    );
    expect(editor.update).not.toHaveBeenCalled();
    expect(editor.gh).not.toHaveBeenCalled();
  });

  it('turns the user setting on from the dialog and goes on', async () => {
    editor.settings = {};
    editor.warn.mockResolvedValue('Turn On');
    editor.update.mockImplementation(async (key: string, value: unknown) => {
      editor.settings['pullRequestReview.enabled'] = value;
      return key;
    });
    await runCommand(host().host);
    expect(editor.update).toHaveBeenCalledExactlyOnceWith('pullRequestReview.enabled', true, 1);
  });

  it('runs nothing in a folder that is not trusted', async () => {
    editor.trusted = false;
    await runCommand(host().host);
    expect(editor.gh).not.toHaveBeenCalled();
  });

  it('puts findings in the Findings view and posts nothing on its own', async () => {
    const target = host();
    await runCommand(target.host);
    expect(target.record).toHaveBeenCalledTimes(1);
    expect(posts()).toEqual([]);
  });

  it('posts a plain comment only after a yes to the exact words', async () => {
    editor.info.mockResolvedValueOnce('Post to GitHub…');
    editor.warn.mockResolvedValueOnce('Post comment');
    await runCommand(host().host);
    const [, options] = editor.warn.mock.calls[0] as [string, { modal: boolean; detail: string }];
    expect(options.modal).toBe(true);
    const [post] = posts();
    const args = post?.[1] as string[];
    expect(args.slice(0, 5)).toEqual(['pr', 'review', '7', '--comment', '--body']);
    expect(options.detail.endsWith(args[5] ?? 'missing')).toBe(true);
    expect(args.join(' ')).not.toContain('--approve');
  });

  it('posts nothing when the person says no', async () => {
    editor.info.mockResolvedValueOnce('Post to GitHub…');
    editor.warn.mockResolvedValueOnce(undefined);
    await runCommand(host().host);
    expect(posts()).toEqual([]);
    expect(editor.error).not.toHaveBeenCalled();
  });

  it('says so when the list cannot be read', async () => {
    editor.gh.mockRejectedValue(new Error('gh is missing'));
    await runCommand(host().host);
    expect(editor.error).toHaveBeenCalledWith(expect.stringContaining('could not be listed'));
  });
});
