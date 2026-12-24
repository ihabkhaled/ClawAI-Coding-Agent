import path from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { CommitChange } from '../../src/core/commit-message.types';
import type { FeatureHost } from '../../src/services/feature-host.types';

interface Repository {
  readonly rootUri: { readonly fsPath: string };
  readonly inputBox: { value: string };
  readonly ui: { readonly selected: boolean };
}

const ui = vi.hoisted(() => ({
  id: '',
  run: undefined as ((argument?: unknown) => Promise<void>) | undefined,
  trusted: true,
  cancelled: false,
  gitEnabled: true,
  folders: [] as unknown[],
  repositories: [] as unknown[],
  /** Buttons the user presses, in any order; everything else is dismissed. */
  presses: new Set<string>(),
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  pick: vi.fn(),
}));

vi.mock('vscode', () => ({
  ProgressLocation: { Notification: 15 },
  l10n: {
    t: (message: string, ...values: string[]) =>
      message.replace(/\{(\d)\}/gu, (_match, index: string) => values[Number(index)] ?? ''),
  },
  extensions: {
    getExtension: () => ({
      isActive: true,
      exports: {
        get enabled() {
          return ui.gitEnabled;
        },
        getAPI: () => ({ repositories: ui.repositories }),
      },
    }),
  },
  commands: {
    registerCommand: (id: string, run: (argument?: unknown) => Promise<void>) => {
      ui.id = id;
      ui.run = run;
      return { dispose: vi.fn() };
    },
  },
  window: {
    showInformationMessage: ui.info,
    showWarningMessage: ui.warn,
    showErrorMessage: ui.error,
    showQuickPick: ui.pick,
    withProgress: (_options: unknown, task: (progress: unknown, token: unknown) => unknown) =>
      task(
        {},
        {
          isCancellationRequested: ui.cancelled,
          onCancellationRequested: () => ({ dispose: vi.fn() }),
        },
      ),
  },
  workspace: {
    get isTrusted() {
      return ui.trusted;
    },
    get workspaceFolders() {
      return ui.folders;
    },
  },
}));

const { registerCommitMessage } =
  await import('../../src/services/features/commit-message-feature');

const root = path.resolve('/work/repo');

function change(diff: string, extra: Partial<CommitChange> = {}): CommitChange {
  return { diff, status: '', truncated: false, subjects: [], ...extra };
}

function diffOf(file: string): string {
  return `diff --git a/${file} b/${file}\n+one\n`;
}

function repository(fsPath = root, value = '', selected = false): Repository {
  return { rootUri: { fsPath }, inputBox: { value }, ui: { selected } };
}

interface Setup {
  readonly staged?: CommitChange;
  readonly unstaged?: CommitChange;
  readonly ignore?: string;
}

function setup({ staged = change(diffOf('src/a.ts')), unstaged = change(''), ignore }: Setup = {}) {
  const readCommitChange = vi.fn(async (_key: string, _path: string, scope: string) =>
    scope === 'staged' ? staged : unstaged,
  );
  const ask = vi.fn(async (_request: { readonly prompt: string }) => '{"subject":"fix: a"}');
  registerCommitMessage({
    studio: {
      git: { readCommitChange },
      files: {
        snapshot: vi.fn(async () =>
          ignore === undefined ? { kind: 'missing' } : { kind: 'file', text: ignore },
        ),
      },
    },
    configuration: { read: () => ({ exclude: ['dist/**'] }) },
    models: { ask },
  } as unknown as FeatureHost);
  return { readCommitChange, ask };
}

async function run(argument?: unknown): Promise<void> {
  await ui.run?.(argument);
  // The last notification is not awaited by the command.
  await new Promise((resolve) => {
    setImmediate(resolve);
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  ui.trusted = true;
  ui.cancelled = false;
  ui.gitEnabled = true;
  ui.presses.clear();
  ui.folders = [{ index: 0, name: 'repo', uri: { scheme: 'file', fsPath: root } }];
  ui.repositories = [repository()];
  const press = async (_message: string, ...rest: unknown[]) =>
    rest.find((item) => typeof item === 'string' && ui.presses.has(item));
  ui.info.mockImplementation(press);
  ui.warn.mockImplementation(press);
});

describe("command 'clawAI.writeCommitMessage'", () => {
  it('registers under its id and writes the staged diff into the message box', async () => {
    const parts = setup();
    const target = repository();
    ui.repositories = [target];

    await run();

    expect(ui.id).toBe('clawAI.writeCommitMessage');
    expect(parts.ask.mock.calls[0]?.[0].prompt).toContain('src/a.ts');
    expect(target.inputBox.value).toBe('fix: a');
  });

  it('says there is nothing to describe, and asks no model, when both diffs are empty', async () => {
    const parts = setup({ staged: change(''), unstaged: change('') });
    const target = repository();
    ui.repositories = [target];
    await run();
    expect(ui.info).toHaveBeenCalledWith('There are no changes to describe.');
    expect(parts.ask).not.toHaveBeenCalled();
    expect(target.inputBox.value).toBe('');
  });

  it('writes nothing when the unstaged fallback is declined', async () => {
    const parts = setup({ staged: change(''), unstaged: change(diffOf('src/b.ts')) });
    const target = repository();
    ui.repositories = [target];
    await run();
    expect(parts.ask).not.toHaveBeenCalled();
    expect(target.inputBox.value).toBe('');
  });

  it('keeps typed text when the user declines to use it as a hint', async () => {
    const parts = setup();
    const target = repository(root, 'my own words');
    ui.repositories = [target];
    await run();
    expect(parts.ask).not.toHaveBeenCalled();
    expect(target.inputBox.value).toBe('my own words');
  });

  it('sends typed text as a hint once accepted, then replaces it', async () => {
    const parts = setup();
    const target = repository(root, 'about login');
    ui.repositories = [target];
    ui.presses = new Set(['Use as a hint']);
    await run();
    expect(parts.ask.mock.calls[0]?.[0].prompt).toContain('about login');
    expect(target.inputBox.value).toBe('fix: a');
  });

  it('restores the earlier text when Undo is pressed', async () => {
    setup();
    const target = repository(root, 'old');
    ui.repositories = [target];
    ui.presses = new Set(['Use as a hint', 'Undo']);
    await run();
    expect(target.inputBox.value).toBe('old');
  });

  it('is an error, not a guess, when no repository is open', async () => {
    const parts = setup();
    ui.repositories = [];
    await run();
    expect(ui.error).toHaveBeenCalledWith('No Git repository is open.');
    expect(parts.ask).not.toHaveBeenCalled();
  });

  it('does nothing when the repository picker is closed', async () => {
    const parts = setup();
    ui.repositories = [repository(root), repository(path.join(root, 'b'))];
    ui.pick.mockResolvedValue(undefined);
    await run();
    expect(ui.pick).toHaveBeenCalledOnce();
    expect(parts.readCommitChange).not.toHaveBeenCalled();
  });

  it('refuses in an untrusted workspace', async () => {
    const parts = setup();
    ui.trusted = false;
    await run();
    expect(ui.info).toHaveBeenCalledWith('Writing a commit message needs a trusted workspace.');
    expect(parts.readCommitChange).not.toHaveBeenCalled();
  });

  it('shows the model failure and leaves the box alone', async () => {
    const parts = setup();
    const target = repository();
    ui.repositories = [target];
    parts.ask.mockRejectedValueOnce(new Error('service down'));
    await run();
    expect(ui.error).toHaveBeenCalledWith('service down');
    expect(target.inputBox.value).toBe('');
  });

  it('writes nothing when the user cancels', async () => {
    const parts = setup();
    ui.cancelled = true;
    await run();
    expect(parts.ask).not.toHaveBeenCalled();
  });
});
