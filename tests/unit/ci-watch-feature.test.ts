import { beforeEach, describe, expect, it, vi } from 'vitest';

import { readCiChecks } from '../../src/core/ci-watch';

import type { FeatureHost } from '../../src/services/feature-host.types';

const editor = vi.hoisted(() => {
  const state = {
    settings: {} as Record<string, unknown>,
    trusted: true,
    commands: new Map<string, () => unknown>(),
    info: vi.fn(),
    warn: vi.fn(),
    input: vi.fn(),
    update: vi.fn(),
    item: { text: '', command: '', tooltip: '', show: vi.fn(), dispose: vi.fn() },
  };
  return state;
});

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...args: string[]) =>
      message.replace(/\{(\d)\}/gu, (_match, index: string) => args[Number(index)] ?? ''),
  },
  ConfigurationTarget: { Global: 1 },
  ProgressLocation: { Notification: 15 },
  StatusBarAlignment: { Left: 1 },
  workspace: {
    get isTrusted() {
      return editor.trusted;
    },
    getConfiguration: () => ({
      inspect: (key: string) => editor.settings[key],
      update: editor.update,
    }),
  },
  commands: {
    registerCommand: (id: string, handler: () => unknown) => {
      editor.commands.set(id, handler);
      return { dispose: () => undefined };
    },
    executeCommand: vi.fn(),
  },
  window: {
    showInformationMessage: editor.info,
    showWarningMessage: editor.warn,
    showInputBox: editor.input,
    createStatusBarItem: () => editor.item,
    withProgress: (_options: unknown, task: (progress: unknown, token: unknown) => unknown) =>
      task({ report: () => undefined }, { onCancellationRequested: () => undefined }),
  },
}));

const source = vi.hoisted(() => ({
  head: vi.fn(),
  checks: vi.fn(),
  logs: vi.fn(),
  checkout: vi.fn(),
  changes: vi.fn(),
}));
vi.mock('../../src/services/ci-watch-source', () => ({
  GhCiWatchSource: class {
    head = source.head;
    checks = source.checks;
    logs = source.logs;
    checkout = source.checkout;
    changes = source.changes;
  },
}));

const { registerCiWatch } = await import('../../src/services/features/ci-watch-feature');

const COMMIT = 'a'.repeat(40);
const FAIL = readCiChecks(
  [{ name: 'unit', status: 'completed', conclusion: 'failure', html_url: null }],
  [],
);

function setup(mode = 'runtime-v2') {
  const release = vi.fn();
  const host = {
    state: { snapshot: { connected: true, runtime: { protocolSelection: { mode } } } },
    workspaceScope: { selectedFolderPath: () => '/repo' },
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    coordinator: {
      runAgent: vi.fn(async (_input: { content: string; requestId: string }) => undefined),
      cancel: vi.fn(async (_requestId: string) => undefined),
    },
    studio: {
      policy: { holdRules: vi.fn(() => release) },
      files: { workspaceRootUri: () => ({ fsPath: '/repo' }) },
      pullRequests: {
        monitor: {
          bindTakeover: vi.fn((_takeover: (pr: unknown) => Promise<boolean>) => undefined),
        },
      },
    },
  };
  registerCiWatch(host as unknown as FeatureHost);
  return { host, release };
}

const start = async (): Promise<void> => {
  await editor.commands.get('clawAI.ciWatch.start')?.();
};

beforeEach(() => {
  vi.resetAllMocks();
  editor.trusted = true;
  editor.settings = { 'ciWatch.enabled': { globalValue: true } };
  editor.input.mockResolvedValue('7');
  editor.warn.mockResolvedValue('Start watching');
  source.head.mockResolvedValue({ branch: 'feat/x', commit: COMMIT, open: true });
  source.checks.mockResolvedValue(FAIL);
  source.logs.mockResolvedValue('Error: boom');
  source.checkout.mockResolvedValue({ branch: 'feat/x', commit: COMMIT, clean: true });
});

describe('the CI watch commands', () => {
  it('is off by default and ignores a repository that turns it on', async () => {
    setup();
    editor.settings = { 'ciWatch.enabled': { workspaceValue: true } };
    editor.warn.mockResolvedValue(undefined);
    await start();
    expect(editor.warn.mock.calls[0]?.[0]).toContain('is off');
    expect(editor.warn.mock.calls[0]?.[1]).toMatchObject({
      modal: true,
      detail: expect.stringContaining('uses your plan allowance'),
    });
    expect(editor.update).not.toHaveBeenCalled();
    expect(editor.input).not.toHaveBeenCalled();
  });

  it('turns the user setting on from the dialog, then asks which pull request', async () => {
    setup();
    editor.settings = {};
    editor.warn.mockResolvedValueOnce('Turn On').mockResolvedValue('Start watching');
    editor.update.mockImplementation(async (_key: string, value: unknown) => {
      editor.settings['ciWatch.enabled'] = { globalValue: value };
    });
    await start();
    expect(editor.update).toHaveBeenCalledExactlyOnceWith('ciWatch.enabled', true, 1);
    expect(editor.input).toHaveBeenCalled();
  });

  it.each([
    ['an untrusted folder', false, 'runtime-v2'],
    ['the older run path', true, 'legacy-v1'],
  ])('does not start in %s', async (_name, trusted, mode) => {
    setup(mode);
    editor.trusted = trusted;
    await start();
    expect(editor.input).not.toHaveBeenCalled();
    expect(source.head).not.toHaveBeenCalled();
  });

  it('starts nothing when the person says no', async () => {
    setup();
    editor.warn.mockResolvedValue(undefined);
    await start();
    expect(source.head).not.toHaveBeenCalled();
  });

  it('runs the fix under the extra rules and lets them go afterwards', async () => {
    const { host, release } = setup();
    await start();
    await vi.waitFor(() => {
      expect(editor.item.dispose).toHaveBeenCalled();
    });
    expect(host.studio.policy.holdRules).toHaveBeenCalledOnce();
    expect(host.coordinator.runAgent.mock.calls[0]?.[0].content).toContain('Error: boom');
    expect(release).toHaveBeenCalledOnce();
    expect(editor.warn.mock.calls.at(-1)?.[0]).toContain('The fix run pushed no new commit.');
  });

  it('cancels the running fix when the person stops the watch', async () => {
    const { host, release } = setup();
    let finish: () => void = () => undefined;
    host.coordinator.runAgent.mockImplementation(
      () =>
        new Promise<undefined>((resolve) => {
          finish = () => {
            resolve(undefined);
          };
        }),
    );
    host.coordinator.cancel.mockImplementation(async () => {
      finish();
      return undefined;
    });
    await start();
    await vi.waitFor(() => {
      expect(host.coordinator.runAgent).toHaveBeenCalled();
    });
    editor.commands.get('clawAI.ciWatch.stop')?.();
    await vi.waitFor(() => {
      expect(release).toHaveBeenCalledOnce();
    });
    const requestId = host.coordinator.runAgent.mock.calls[0]?.[0].requestId;
    expect(host.coordinator.cancel).toHaveBeenCalledWith(requestId);
    await vi.waitFor(() => {
      expect(editor.info.mock.calls.at(-1)?.[0]).toContain('You stopped it.');
    });
  });

  it('leaves "Fix it" to the single run while the feature is off', async () => {
    const { host } = setup();
    editor.settings = {};
    const takeover = host.studio.pullRequests.monitor.bindTakeover.mock.calls[0]?.[0];
    await expect(takeover?.({ rootKey: 'workspace-0', number: 7 })).resolves.toBe(false);
    expect(editor.warn).not.toHaveBeenCalled();
  });
});
