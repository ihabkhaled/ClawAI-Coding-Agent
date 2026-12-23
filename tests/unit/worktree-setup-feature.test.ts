import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => {
  const settings: Record<string, unknown> = {};
  return { trusted: true, settings, commands: new Map<string, () => Promise<void>>() };
});
const windowMock = vi.hoisted(() => ({
  showWarningMessage: vi.fn(),
  showErrorMessage: vi.fn(),
}));
const fileSetup = vi.hoisted(() => ({ run: vi.fn() }));
const setupCommand = vi.hoisted(() => ({ runWorktreeSetup: vi.fn() }));
const gitMock = vi.hoisted(() => ({ worktreeGit: vi.fn() }));

vi.mock('vscode', () => ({
  Disposable: class {
    constructor(private readonly callback: () => void) {}
    dispose(): void {
      this.callback();
    }
  },
  Uri: {
    joinPath: (base: { fsPath: string }, name: string) => ({ fsPath: `${base.fsPath}/${name}` }),
  },
  commands: {
    registerCommand: (name: string, handler: () => Promise<void>) => {
      state.commands.set(name, handler);
      return { dispose: () => state.commands.delete(name) };
    },
  },
  l10n: {
    t: (message: string, ...values: string[]) =>
      message.replaceAll(/\{(\d+)\}/gu, (_all, index: string) => values[Number(index)] ?? ''),
  },
  window: windowMock,
  workspace: {
    get isTrusted() {
      return state.trusted;
    },
    workspaceFolders: [],
  },
}));
vi.mock('../../src/services/feature-settings', () => ({
  userSetting: (key: string, _schema: unknown, fallback: unknown) =>
    key in state.settings ? state.settings[key] : fallback,
}));
vi.mock('../../src/services/worktree-file-setup', () => ({
  namesOf: (paths: readonly string[]) => paths.join(', '),
  WorktreeFileSetup: class {
    run = fileSetup.run;
  },
}));
vi.mock('../../src/services/worktree-setup-command', () => ({
  ...setupCommand,
  worktreeSetupCommandSchema: {},
}));
vi.mock('../../src/infrastructure/worktree-git', () => gitMock);

const { registerWorktreeSetup } =
  await import('../../src/services/features/worktree-setup-feature');
const { worktreePreparation } = await import('../../src/infrastructure/worktree-preparation');

const created = { source: '/repo', path: '/storage/agent-worktrees/one', rootKey: 'root-one' };

const host = {
  logger: { info: vi.fn(), warn: vi.fn() },
  context: { globalStorageUri: { fsPath: '/storage' } },
  workspaceScope: { selectedFolder: () => ({ uri: { fsPath: '/repo' } }) },
  studio: {},
} as never;

let registered: readonly { dispose(): void }[] = [];

beforeEach(() => {
  vi.clearAllMocks();
  state.trusted = true;
  state.settings = {};
  state.commands.clear();
  fileSetup.run.mockResolvedValue(undefined);
  setupCommand.runWorktreeSetup.mockResolvedValue({ kind: 'passed' });
  gitMock.worktreeGit.mockResolvedValue('');
  registered = registerWorktreeSetup(host);
});
afterEach(() => {
  for (const item of registered) item.dispose();
  worktreePreparation.finished(created.path);
});

const prepare = () => worktreePreparation.created(created, new AbortController().signal);

describe('preparing a new worktree', () => {
  it('does nothing by default: the copy and the command are both off', async () => {
    await prepare();

    expect(fileSetup.run).not.toHaveBeenCalled();
    expect(setupCommand.runWorktreeSetup).not.toHaveBeenCalled();
  });

  it('does nothing in an untrusted workspace, even with both settings on', async () => {
    state.trusted = false;
    state.settings = { 'worktree.copyIgnoredFiles': true, 'worktree.setupCommand': ['npm', 'ci'] };

    await prepare();

    expect(fileSetup.run).not.toHaveBeenCalled();
    expect(setupCommand.runWorktreeSetup).not.toHaveBeenCalled();
  });

  it('copies the files, then runs the user command inside the new worktree', async () => {
    state.settings = { 'worktree.copyIgnoredFiles': true, 'worktree.setupCommand': ['npm', 'ci'] };

    await prepare();

    expect(fileSetup.run).toHaveBeenCalledWith(created, expect.anything());
    expect(setupCommand.runWorktreeSetup).toHaveBeenCalledWith(
      host,
      ['npm', 'ci'],
      'root-one',
      expect.anything(),
    );
  });

  it('keeps the worktree usable when the copy fails, and still runs the command', async () => {
    state.settings = { 'worktree.copyIgnoredFiles': true, 'worktree.setupCommand': ['npm', 'ci'] };
    fileSetup.run.mockRejectedValue(new Error('disk full'));

    await prepare();

    expect(windowMock.showWarningMessage).toHaveBeenCalledWith(
      'The new worktree could not be prepared. It still works; see the log.',
    );
    expect(setupCommand.runWorktreeSetup).toHaveBeenCalledOnce();
  });

  it('says so when the command was refused, and when it failed', async () => {
    state.settings = { 'worktree.setupCommand': ['npm', 'ci'] };
    setupCommand.runWorktreeSetup.mockResolvedValueOnce({ kind: 'refused' });
    await prepare();
    expect(windowMock.showWarningMessage).toHaveBeenCalledWith(
      'The worktree set-up command was not allowed, so it did not run.',
    );

    setupCommand.runWorktreeSetup.mockResolvedValueOnce({ kind: 'failed', detail: 'no network' });
    await prepare();
    expect(windowMock.showWarningMessage).toHaveBeenCalledWith(
      'The worktree set-up command failed: no network',
    );
  });

  it('warns when the command changed files that git does not ignore', async () => {
    state.settings = { 'worktree.setupCommand': ['npm', 'ci'] };
    gitMock.worktreeGit
      .mockResolvedValueOnce('package-lock.json\0')
      .mockResolvedValueOnce('new.txt\0');

    await prepare();

    expect(windowMock.showWarningMessage).toHaveBeenCalledWith(
      expect.stringContaining('package-lock.json, new.txt'),
    );
  });
});

describe('the manage command', () => {
  it('is registered and refuses an untrusted workspace', async () => {
    state.trusted = false;

    await state.commands.get('clawAI.manageWorktrees')?.();

    expect(windowMock.showWarningMessage).toHaveBeenCalledWith(
      'Managing agent worktrees needs a trusted workspace.',
    );
  });
});
