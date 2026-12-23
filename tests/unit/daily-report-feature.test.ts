import { beforeEach, describe, expect, it, vi } from 'vitest';

interface FakePanel {
  readonly webview: { html: string };
  readonly dispose: ReturnType<typeof vi.fn>;
}

const world = vi.hoisted(() => ({
  trusted: true,
  commands: new Map<string, (...args: unknown[]) => unknown>(),
  panels: [] as unknown[],
  options: [] as unknown[],
  warn: vi.fn(),
  gitCommits: vi.fn(),
}));

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...args: unknown[]) =>
      args.reduce<string>(
        (text, value, index) => text.replace(`{${String(index)}}`, String(value)),
        message,
      ),
  },
  env: { language: 'en' },
  ViewColumn: { Active: -1 },
  workspace: {
    get isTrusted() {
      return world.trusted;
    },
  },
  window: {
    showWarningMessage: world.warn,
    createWebviewPanel: (_type: string, _title: string, _column: number, options: unknown) => {
      let disposed: () => void = () => undefined;
      const panel = {
        webview: { html: '' },
        dispose: vi.fn(() => {
          disposed();
        }),
        onDidDispose: (listener: () => void) => {
          disposed = listener;
        },
      };
      world.panels.push(panel);
      world.options.push(options);
      return panel;
    },
  },
  commands: {
    registerCommand: (id: string, handler: (...args: unknown[]) => unknown) => {
      world.commands.set(id, handler);
      return { dispose: () => undefined };
    },
  },
}));
vi.mock('../../src/infrastructure/git-own-commits', () => ({ gitOwnCommits: world.gitCommits }));
vi.mock('../../src/services/daily-report-day-picker', () => ({
  pickReportDay: async () => undefined,
}));

import { registerDailyReport } from '../../src/services/features/daily-report-feature';

import type { FeatureHost } from '../../src/services/feature-host.types';

const SHA = `sha256:${'a'.repeat(64)}`;

function journal(account = 'user:me') {
  const now = new Date().toISOString();
  return {
    schemaVersion: 1,
    runId: 'runtime:one',
    threadId: 'thread:one',
    lifecycle: 'completed',
    goal: 'Fix the login page',
    policySnapshotHash: SHA,
    capabilitySnapshotHash: SHA,
    fingerprints: {
      account,
      workspace: 'workspace:one',
      target: 't',
      policy: 'p',
      files: SHA,
      gitHead: 'g',
    },
    invocations: [],
    fileTransactionIds: [],
    processHandles: [],
    serviceHandles: [],
    budget: {},
    evidenceReferences: [],
    labels: [],
    pinned: false,
    lastEventSequence: -1,
    createdAt: now,
    updatedAt: now,
  };
}

function setup(journals: unknown[], ask = vi.fn(async () => 'A short summary.')) {
  const state = {
    snapshot: { user: { id: 'user:me' } as { id: string } | undefined, history: [] as unknown[] },
  };
  const host = {
    state,
    workspaceScope: {
      selectedFolder: () => ({ uri: { scheme: 'file', fsPath: '/work' } }),
      snapshot: () => ({ selectedFolderKey: 'workspace:one' }),
    },
    studio: { journals: { list: async () => journals } },
    models: { ask },
  } as unknown as FeatureHost;
  registerDailyReport(host);
  return { state, ask };
}

const run = (id: string, ...args: unknown[]) => world.commands.get(id)?.(...args);
const lastPanel = () => world.panels.at(-1) as FakePanel;

describe('the daily report feature', () => {
  beforeEach(() => {
    world.trusted = true;
    world.commands.clear();
    world.panels.length = 0;
    world.options.length = 0;
    world.warn.mockReset();
    world.gitCommits.mockReset();
    world.gitCommits.mockResolvedValue([]);
  });

  it('registers the report and the summary command', () => {
    setup([]);
    expect([...world.commands.keys()].sort()).toEqual([
      'clawAI.showDailyReport',
      'clawAI.summarizeDailyReport',
    ]);
  });

  it('opens nothing in a workspace the user does not trust', async () => {
    world.trusted = false;
    setup([journal()]);

    await run('clawAI.showDailyReport', 'today');

    expect(world.warn).toHaveBeenCalledOnce();
    expect(world.panels).toHaveLength(0);
    expect(world.gitCommits).not.toHaveBeenCalled();
  });

  it('opens a page that runs no script, allows one command and asks no model by itself', async () => {
    const { ask } = setup([journal()]);

    await run('clawAI.showDailyReport', 'today');

    expect(world.options[0]).toEqual({
      enableScripts: false,
      enableCommandUris: ['clawAI.summarizeDailyReport'],
      localResourceRoots: [],
    });
    expect(lastPanel().webview.html).toContain('Fix the login page');
    expect(lastPanel().webview.html).toContain('command:clawAI.summarizeDailyReport');
    expect(ask).not.toHaveBeenCalled();
  });

  it('keeps out the work of another account', async () => {
    setup([journal('user:someone-else')]);

    await run('clawAI.showDailyReport', 'today');

    expect(lastPanel().webview.html).not.toContain('Fix the login page');
  });

  it('writes the summary once, from the page, when the user asks', async () => {
    const { ask } = setup([journal()]);
    await run('clawAI.showDailyReport', 'today');

    await run('clawAI.summarizeDailyReport');
    await run('clawAI.summarizeDailyReport');

    expect(ask).toHaveBeenCalledOnce();
    const [question] = ask.mock.calls[0] as unknown as [{ prompt: string }, AbortSignal];
    expect(question.prompt).toContain('Fix the login page');
    expect(lastPanel().webview.html).toContain('A short summary.');
  });

  it('shows why a summary failed and lets the user try again', async () => {
    const ask = vi.fn(async () => {
      throw new Error('model down');
    });
    setup([journal()], ask);
    await run('clawAI.showDailyReport', 'today');

    await run('clawAI.summarizeDailyReport');

    expect(lastPanel().webview.html).toContain('model down');
    expect(lastPanel().webview.html).toContain('command:clawAI.summarizeDailyReport');
    await run('clawAI.summarizeDailyReport');
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('writes nothing for a day with no work', async () => {
    const { ask } = setup([]);
    await run('clawAI.showDailyReport', 'today');

    await run('clawAI.summarizeDailyReport');

    expect(ask).not.toHaveBeenCalled();
    expect(lastPanel().webview.html).not.toContain('command:clawAI.summarizeDailyReport');
  });

  it('closes the page instead of summarizing it for the next account', async () => {
    const { ask, state } = setup([journal()]);
    await run('clawAI.showDailyReport', 'today');

    state.snapshot.user = { id: 'user:next' };
    await run('clawAI.summarizeDailyReport');

    expect(ask).not.toHaveBeenCalled();
    expect(lastPanel().dispose).toHaveBeenCalled();
  });

  it('does nothing when the day picker is closed', async () => {
    setup([journal()]);

    await run('clawAI.showDailyReport');

    expect(world.panels).toHaveLength(0);
  });
});
