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
    registerCommand: (_id: string, run: (argument?: unknown) => Promise<void>) => {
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
const READY = 'The commit message is ready. Check it before you commit.';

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

describe('write the commit message', () => {
  it('fills the message box from the staged change', async () => {
    const parts = setup();
    const target = repository();
    ui.repositories = [target];

    await run();

    expect(target.inputBox.value).toBe('fix: a');
    expect(parts.readCommitChange).toHaveBeenCalledOnce();
    expect(parts.readCommitChange).toHaveBeenCalledWith(
      'workspace-1',
      root,
      'staged',
      expect.anything(),
    );
    expect(ui.info).toHaveBeenCalledWith(READY, 'Undo');
  });

  it('puts the typed text back on undo', async () => {
    const parts = setup();
    const target = repository(root, 'ABC-1');
    ui.repositories = [target];
    ui.presses = new Set(['Use as a hint', 'Undo']);

    await run();

    expect(parts.ask.mock.calls[0]?.[0].prompt).toContain('"hint":"ABC-1"');
    expect(ui.info).toHaveBeenCalledWith(READY, 'Undo');
    expect(target.inputBox.value).toBe('ABC-1');
  });

  it('does not undo over a message the user has edited', async () => {
    setup();
    const target = repository();
    ui.repositories = [target];
    ui.info.mockImplementation(async (message: string) => {
      if (message !== READY) return undefined;
      target.inputBox.value = 'my edit';
      return 'Undo';
    });

    await run();

    expect(target.inputBox.value).toBe('my edit');
  });

  it('asks nothing when the typed text may not be replaced', async () => {
    const parts = setup();
    const target = repository(root, 'mine');
    ui.repositories = [target];

    await run();

    expect(parts.ask).not.toHaveBeenCalled();
    expect(target.inputBox.value).toBe('mine');
  });

  it('keeps text typed while the model was working', async () => {
    const parts = setup();
    const target = repository();
    ui.repositories = [target];
    parts.ask.mockImplementation(async () => {
      target.inputBox.value = 'typed later';
      return '{"subject":"fix: a"}';
    });

    await run();
    expect(target.inputBox.value).toBe('typed later');

    target.inputBox.value = '';
    ui.presses = new Set(['Use the new message']);
    await run();
    expect(target.inputBox.value).toBe('fix: a');
  });

  it('offers the unstaged change when nothing is staged', async () => {
    const parts = setup({ staged: change(''), unstaged: change(diffOf('src/b.ts')) });

    await run();
    expect(parts.ask).not.toHaveBeenCalled();

    ui.presses = new Set(['Use unstaged changes']);
    await run();
    expect(parts.ask.mock.calls[0]?.[0].prompt).toContain('src/b.ts');
  });

  it('says when there is nothing to describe', async () => {
    const parts = setup({ staged: change('') });

    await run();

    expect(ui.info).toHaveBeenCalledWith('There are no changes to describe.');
    expect(parts.ask).not.toHaveBeenCalled();
  });

  it('sends nothing when the change holds a secret', async () => {
    const generated = ['aB3', 'dE9', 'qR7', 'zL2', 'mN5'].join('');
    const parts = setup({
      staged: change(`${diffOf('src/a.ts')}+password = "${generated}"\n`),
    });

    await run();

    expect(parts.ask).not.toHaveBeenCalled();
    expect(ui.warn.mock.calls[0]?.[0]).toContain('holds a secret');
    expect(ui.warn.mock.calls[0]?.[0]).not.toContain(generated);
  });

  it('honours the exclude setting and .clawai/ignore, and says what was not read', async () => {
    const staged = change(diffOf('src/a.ts') + diffOf('dist/out.js') + diffOf('private/plan.md'));
    const parts = setup({ staged, ignore: '# mine\nprivate/**\n' });

    await run();

    const prompt = parts.ask.mock.calls[0]?.[0].prompt;
    expect(prompt).not.toContain('dist/out.js');
    expect(prompt).not.toContain('private/plan.md');
    expect(ui.warn).toHaveBeenCalledWith(
      'Only part of the change was read (1 of 3 files in full), so check the commit message.',
      'Undo',
    );
  });

  it('matches the exclusions of a folder inside a larger repository', async () => {
    ui.repositories = [repository(path.dirname(root))];
    const parts = setup({ staged: change(diffOf('repo/dist/out.js')) });

    await run();

    expect(parts.ask).not.toHaveBeenCalled();
    expect(ui.warn.mock.calls[0]?.[0]).toContain('None of the changed files');
  });

  it('writes to the repository whose button was pressed', async () => {
    const parts = setup();
    const first = repository(root, '', true);
    const second = repository(path.join(root, 'nested'));
    ui.repositories = [first, second];

    await run({ rootUri: { fsPath: path.join(root, 'nested') } });

    expect(ui.pick).not.toHaveBeenCalled();
    expect(parts.readCommitChange.mock.calls[0]?.[1]).toBe(path.join(root, 'nested'));
    expect([first.inputBox.value, second.inputBox.value]).toEqual(['', 'fix: a']);
  });

  it('never falls back to another repository', async () => {
    const parts = setup();

    await run({ rootUri: { fsPath: path.join(root, 'closed') } });

    expect(ui.error).toHaveBeenCalledWith('That repository is no longer open.');
    expect(parts.readCommitChange).not.toHaveBeenCalled();
  });

  it('asks which repository when there are several, the selected one first', async () => {
    const parts = setup();
    const second = repository(path.join(root, 'nested'), '', true);
    ui.repositories = [repository(), second];
    ui.pick.mockImplementation(async (items: readonly unknown[]) => items[0]);

    await run();

    expect(second.inputBox.value).toBe('fix: a');
    ui.pick.mockResolvedValue(undefined);
    await run();
    expect(parts.ask).toHaveBeenCalledOnce();
  });

  it('refuses a repository outside the workspace folders', async () => {
    const parts = setup();
    ui.repositories = [repository(path.resolve('/elsewhere'))];

    await run();

    expect(ui.error).toHaveBeenCalledWith(
      'This repository is not part of the open workspace folders.',
    );
    expect(parts.readCommitChange).not.toHaveBeenCalled();
  });

  it('does nothing in an untrusted workspace, and explains a missing Git', async () => {
    const parts = setup();
    ui.trusted = false;
    await run();
    expect(ui.info).toHaveBeenCalledWith('Writing a commit message needs a trusted workspace.');

    ui.trusted = true;
    ui.gitEnabled = false;
    await run();
    expect(ui.error.mock.calls[0]?.[0]).toContain('Git extension is not available');
    expect(parts.readCommitChange).not.toHaveBeenCalled();
  });

  it('changes nothing when cancelled', async () => {
    const parts = setup();
    ui.cancelled = true;

    await run();

    expect(parts.ask).not.toHaveBeenCalled();
    expect(ui.error).not.toHaveBeenCalled();
  });

  it('leaves the box alone on an unusable answer or a failure, and can run again', async () => {
    const parts = setup();
    const target = repository();
    ui.repositories = [target];
    parts.ask.mockResolvedValueOnce('Sure! Here it is.');
    await run();
    parts.ask.mockRejectedValueOnce(new Error('offline'));
    await run();

    expect(target.inputBox.value).toBe('');
    expect(ui.error.mock.calls.map(([message]) => String(message))).toEqual([
      'The model did not give a usable commit message. Nothing was changed.',
      'offline',
    ]);

    await run();
    expect(target.inputBox.value).toBe('fix: a');
  });

  it('runs one at a time', async () => {
    const parts = setup();
    let finish: (answer: string) => void = () => undefined;
    parts.ask.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          finish = resolve;
        }),
    );

    const first = ui.run?.();
    await vi.waitFor(() => {
      expect(parts.ask).toHaveBeenCalledOnce();
    });
    await run();

    expect(ui.info).toHaveBeenCalledWith('A commit message is already being written.');
    finish('{"subject":"fix: a"}');
    await first;
    expect(parts.ask).toHaveBeenCalledOnce();
  });
});
