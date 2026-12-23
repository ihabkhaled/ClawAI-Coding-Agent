import { beforeEach, describe, expect, it, vi } from 'vitest';

const windowMock = vi.hoisted(() => ({
  showInformationMessage: vi.fn(),
  showWarningMessage: vi.fn(),
  showQuickPick: vi.fn(),
}));
const copier = vi.hoisted(() => ({
  findIncludedFiles: vi.fn(),
  copyIncludedFiles: vi.fn(),
}));

vi.mock('vscode', () => ({
  CancellationTokenSource: class {
    readonly token = {};
    cancelled = false;
    cancel(): void {
      this.cancelled = true;
    }
    disposed = false;
    dispose(): void {
      this.disposed = true;
    }
  },
  l10n: {
    t: (message: string, ...values: string[]) =>
      message.replaceAll(/\{(\d+)\}/gu, (_all, index: string) => values[Number(index)] ?? ''),
  },
  window: windowMock,
}));
vi.mock('../../src/infrastructure/worktree-file-copier', () => copier);

const { WorktreeFileSetup } = await import('../../src/services/worktree-file-setup');

const created = { source: '/repo', path: '/repo/.clawai/worktrees/one', rootKey: 'root-one' };
const file = (path: string, size = 100) => ({ path, size, modifiedMs: 1 });

function setup(allowSecrets = false) {
  const log = vi.fn();
  return { log, files: new WorktreeFileSetup({ allowSecrets: () => allowSecrets, log }) };
}

function found(candidates: ReturnType<typeof file>[], leftOut: unknown[] = []) {
  copier.findIncludedFiles.mockResolvedValue({ kind: 'found', candidates, leftOut });
}

function pickedPaths(): string[] {
  const items = windowMock.showQuickPick.mock.calls.at(-1)?.[0] as readonly { label: string }[];
  return items.map(({ label }) => label);
}

beforeEach(() => {
  vi.clearAllMocks();
  copier.copyIncludedFiles.mockImplementation(
    async (_source, _path, files: { path: string }[]) => ({
      copied: files.map((entry) => entry.path),
      leftOut: [],
    }),
  );
});

describe('WorktreeFileSetup', () => {
  it('does nothing when the repository has no include file', async () => {
    copier.findIncludedFiles.mockResolvedValue({ kind: 'none' });

    await setup().files.run(created, new AbortController().signal);

    expect(windowMock.showQuickPick).not.toHaveBeenCalled();
    expect(copier.copyIncludedFiles).not.toHaveBeenCalled();
  });

  it('tells once, and copies nothing, when the include file cannot be used', async () => {
    copier.findIncludedFiles.mockResolvedValue({ kind: 'unusable' });
    const { files } = setup();

    await files.run(created, new AbortController().signal);
    await files.run(created, new AbortController().signal);

    expect(windowMock.showWarningMessage).toHaveBeenCalledTimes(1);
    expect(copier.copyIncludedFiles).not.toHaveBeenCalled();
  });

  it('asks first, and copies only what was picked', async () => {
    found([file('.env.local'), file('local.settings.json')]);
    windowMock.showQuickPick.mockImplementation(async (items: { file: unknown; label: string }[]) =>
      items.filter(({ label }) => label === 'local.settings.json'),
    );

    await setup(true).files.run(created, new AbortController().signal);

    const [, , chosen] = copier.copyIncludedFiles.mock.calls[0] as [
      string,
      string,
      { path: string }[],
    ];
    expect(chosen.map((entry) => entry.path)).toEqual(['local.settings.json']);
    expect(windowMock.showInformationMessage).toHaveBeenCalledOnce();
  });

  it('never offers a secret-looking file unless the user setting allows it, and never ticks one', async () => {
    found([file('.env'), file('keys/server.pem'), file('local.settings.json')]);
    windowMock.showQuickPick.mockResolvedValue([]);

    const refusing = setup(false);
    await refusing.files.run(created, new AbortController().signal);
    expect(pickedPaths()).toEqual(['local.settings.json']);
    expect(windowMock.showWarningMessage).toHaveBeenCalledWith(
      expect.stringContaining('may hold secrets: .env, keys/server.pem'),
    );

    await setup(true).files.run(created, new AbortController().signal);
    const items = windowMock.showQuickPick.mock.calls.at(-1)?.[0] as readonly {
      label: string;
      picked: boolean;
    }[];
    expect(items.map(({ label }) => label).sort()).toEqual([
      '.env',
      'keys/server.pem',
      'local.settings.json',
    ]);
    expect(items.filter(({ picked }) => picked).map(({ label }) => label)).toEqual([
      'local.settings.json',
    ]);
  });

  it('copies nothing when the list is closed, and asks again for the next worktree', async () => {
    found([file('local.settings.json')]);
    windowMock.showQuickPick.mockResolvedValue(undefined);
    const { files } = setup();

    await files.run(created, new AbortController().signal);
    await files.run(created, new AbortController().signal);

    expect(windowMock.showQuickPick).toHaveBeenCalledTimes(2);
    expect(copier.copyIncludedFiles).toHaveBeenCalledWith(
      '/repo',
      created.path,
      [],
      expect.anything(),
    );
    expect(windowMock.showInformationMessage).not.toHaveBeenCalled();
  });

  it('reuses an answer only for the very same list', async () => {
    windowMock.showQuickPick.mockImplementation(async (items: unknown[]) => items);
    const { files } = setup();
    found([file('a.local')]);

    await files.run(created, new AbortController().signal);
    await files.run(created, new AbortController().signal);
    expect(windowMock.showQuickPick).toHaveBeenCalledTimes(1);

    found([file('a.local', 200)]);
    await files.run(created, new AbortController().signal);
    found([file('a.local'), file('b.local')]);
    await files.run(created, new AbortController().signal);
    expect(windowMock.showQuickPick).toHaveBeenCalledTimes(3);
  });

  it('asks nothing and copies nothing when the plan is empty', async () => {
    found([file('big.local', 50 * 1024 * 1024)]);

    await setup().files.run(created, new AbortController().signal);

    expect(windowMock.showQuickPick).not.toHaveBeenCalled();
    expect(copier.copyIncludedFiles).toHaveBeenCalledWith(
      '/repo',
      created.path,
      [],
      expect.anything(),
    );
  });

  it('names what was left out and logs it', async () => {
    found([file('a.local')], [{ path: 'linked.local', reason: 'link' }]);
    windowMock.showQuickPick.mockImplementation(async (items: unknown[]) => items);
    copier.copyIncludedFiles.mockResolvedValue({
      copied: [],
      leftOut: [{ path: 'a.local', reason: 'exists' }],
    });
    const { files, log } = setup();

    await files.run(created, new AbortController().signal);

    expect(windowMock.showWarningMessage).toHaveBeenCalledWith(
      expect.stringContaining('linked.local, a.local'),
    );
    expect(log).toHaveBeenCalledWith('Files left out of a new worktree', expect.any(Array));
  });

  it('stops without copying when the run is cancelled', async () => {
    found([file('a.local')]);
    const controller = new AbortController();
    windowMock.showQuickPick.mockImplementation(async (items: unknown[]) => {
      controller.abort();
      return items;
    });

    await expect(setup().files.run(created, controller.signal)).rejects.toThrow();
    expect(copier.copyIncludedFiles).not.toHaveBeenCalled();
  });
});
