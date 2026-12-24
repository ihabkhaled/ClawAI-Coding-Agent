import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const editor = vi.hoisted(() => {
  const empty = (): Record<string, unknown> => ({});
  return {
    global: empty(),
    repository: empty(),
    trusted: true,
    info: vi.fn(),
    warn: vi.fn(),
    pick: vi.fn(),
    empty,
  };
});
const copier = vi.hoisted(() => ({ findIncludedFiles: vi.fn(), copyIncludedFiles: vi.fn() }));

vi.mock('vscode', () => ({
  Disposable: class {
    constructor(private readonly callback: () => void) {}
    dispose(): void {
      this.callback();
    }
  },
  CancellationTokenSource: class {
    readonly token = {};
    cancel = vi.fn();
    dispose = vi.fn();
  },
  Uri: {
    joinPath: (base: { fsPath: string }, name: string) => ({ fsPath: `${base.fsPath}/${name}` }),
  },
  commands: { registerCommand: () => ({ dispose: () => undefined }) },
  l10n: {
    t: (message: string, ...values: string[]) =>
      message.replaceAll(/\{(\d+)\}/gu, (_all, index: string) => values[Number(index)] ?? ''),
  },
  window: {
    showInformationMessage: editor.info,
    showWarningMessage: editor.warn,
    showErrorMessage: vi.fn(),
    showQuickPick: editor.pick,
  },
  workspace: {
    get isTrusted() {
      return editor.trusted;
    },
    workspaceFolders: [],
    getConfiguration: () => ({
      inspect: (key: string) => ({
        globalValue: editor.global[key],
        workspaceValue: editor.repository[key],
      }),
    }),
  },
}));
vi.mock('../../src/infrastructure/worktree-file-copier', () => copier);
vi.mock('../../src/infrastructure/worktree-git', () => ({ worktreeGit: vi.fn(async () => '') }));

const { registerWorktreeSetup } =
  await import('../../src/services/features/worktree-setup-feature');
const { worktreePreparation } = await import('../../src/infrastructure/worktree-preparation');

const created = { source: '/repo', path: '/storage/agent-worktrees/secret', rootKey: 'root' };
const file = (path: string) => ({ path, size: 10, modifiedMs: 1 });
const host = {
  logger: { info: vi.fn(), warn: vi.fn() },
  context: { globalStorageUri: { fsPath: '/storage' } },
  workspaceScope: { selectedFolder: () => ({ uri: { fsPath: '/repo' } }) },
  studio: {},
} as never;

let registered: readonly { dispose(): void }[] = [];

beforeEach(() => {
  vi.clearAllMocks();
  editor.global = { 'worktree.copyIgnoredFiles': true };
  editor.repository = editor.empty();
  editor.trusted = true;
  copier.findIncludedFiles.mockResolvedValue({
    kind: 'found',
    candidates: [file('.env'), file('config/secrets.json'), file('node_modules_cache.txt')],
    leftOut: [],
  });
  copier.copyIncludedFiles.mockImplementation(
    async (_source: string, _path: string, files: { path: string }[]) => ({
      copied: files.map((entry) => entry.path),
      leftOut: [],
    }),
  );
  // Accept whatever is offered, as a user who ticks everything shown.
  editor.pick.mockImplementation(async (items: unknown[]) => items);
  registered = registerWorktreeSetup(host);
});
afterEach(() => {
  for (const item of registered) item.dispose();
  worktreePreparation.finished(created.path);
});

const prepare = () => worktreePreparation.created(created, new AbortController().signal);
const offered = (): string[] =>
  (editor.pick.mock.calls.at(0)?.[0] as { label: string }[] | undefined)?.map(
    ({ label }) => label,
  ) ?? [];
const copied = (): string[] =>
  (copier.copyIncludedFiles.mock.calls.at(0)?.[2] as { path: string }[] | undefined)?.map(
    ({ path }) => path,
  ) ?? [];

describe('worktree.copySecretFiles', () => {
  it('false (the default): secret-looking files are not offered, not copied, and the user is told', async () => {
    await prepare();

    expect(offered()).toEqual(['node_modules_cache.txt']);
    expect(copied()).toEqual(['node_modules_cache.txt']);
    expect(editor.warn).toHaveBeenCalledWith(expect.stringContaining('.env'));
    expect(editor.warn).toHaveBeenCalledWith(
      expect.stringContaining('clawAI.worktree.copySecretFiles'),
    );
  });

  it('false written out loud behaves the same as the default', async () => {
    editor.global['worktree.copySecretFiles'] = false;
    await prepare();
    expect(copied()).toEqual(['node_modules_cache.txt']);
  });

  it('true: the secret-looking files are offered and copied, but never pre-ticked', async () => {
    editor.global['worktree.copySecretFiles'] = true;
    await prepare();

    expect(offered()).toEqual(['.env', 'config/secrets.json', 'node_modules_cache.txt']);
    expect(copied()).toEqual(['.env', 'config/secrets.json', 'node_modules_cache.txt']);
    const items = editor.pick.mock.calls.at(0)?.[0] as { label: string; picked: boolean }[];
    expect(items.map(({ label, picked }) => [label, picked])).toEqual([
      ['.env', false],
      ['config/secrets.json', false],
      ['node_modules_cache.txt', true],
    ]);
  });

  it('true but the user picks nothing: nothing is copied', async () => {
    editor.global['worktree.copySecretFiles'] = true;
    editor.pick.mockResolvedValue(undefined);
    await prepare();
    expect(copied()).toEqual([]);
  });

  it('a repository that sets it to true changes nothing: only the user setting counts', async () => {
    editor.repository['worktree.copySecretFiles'] = true;
    await prepare();
    expect(offered()).not.toContain('.env');
    expect(copied()).toEqual(['node_modules_cache.txt']);
  });

  it('is read again for every worktree, so turning it on takes effect at once', async () => {
    await prepare();
    expect(copied()).not.toContain('.env');
    worktreePreparation.finished(created.path);
    copier.copyIncludedFiles.mockClear();
    editor.pick.mockClear();
    editor.global['worktree.copySecretFiles'] = true;
    await prepare();
    expect(copied()).toContain('.env');
  });

  it('is not reached at all when copying ignored files is off', async () => {
    editor.global = { 'worktree.copySecretFiles': true };
    await prepare();
    expect(copier.findIncludedFiles).not.toHaveBeenCalled();
    expect(editor.pick).not.toHaveBeenCalled();
  });

  it('is not reached in an untrusted workspace', async () => {
    editor.global['worktree.copySecretFiles'] = true;
    editor.trusted = false;
    await prepare();
    expect(copier.findIncludedFiles).not.toHaveBeenCalled();
  });

  it('after dispose a new worktree is no longer prepared', async () => {
    editor.global['worktree.copySecretFiles'] = true;
    for (const item of registered) item.dispose();
    await prepare();
    expect(copier.findIncludedFiles).not.toHaveBeenCalled();
  });
});
