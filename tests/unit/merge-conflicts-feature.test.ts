import { beforeEach, describe, expect, it, vi } from 'vitest';

const host = vi.hoisted(() => ({
  commands: new Map<string, () => Promise<void>>(),
  cancel: { now: false },
  workspace: { isTrusted: true, fs: { stat: vi.fn() } },
  window: {
    showInformationMessage: vi.fn(),
    showWarningMessage: vi.fn(),
    showErrorMessage: vi.fn(),
    withProgress: vi.fn(),
  },
}));

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...args: string[]) =>
      message.replace(/\{(\d)\}/gu, (_match, index: string) => args[Number(index)] ?? ''),
  },
  ProgressLocation: { Notification: 15 },
  commands: {
    registerCommand: (id: string, run: () => Promise<void>) => {
      host.commands.set(id, run);
      return { dispose: vi.fn() };
    },
  },
  window: host.window,
  workspace: host.workspace,
}));

const { registerMergeConflicts } =
  await import('../../src/services/features/merge-conflicts-feature');

import type { FeatureHost } from '../../src/services/feature-host.types';

const conflicted = '<<<<<<< HEAD\nours\n=======\ntheirs\n>>>>>>> feature\nend\n';
const goodAnswer = JSON.stringify({
  resolvedText: 'ours\ntheirs',
  reason: 'kept both [open](command:x)',
  confidence: 'low',
});

interface Setup {
  readonly output?: string;
  readonly files?: Readonly<Record<string, string>>;
}

function setup({ output = 'src/a.ts\n', files = { 'src/a.ts': conflicted } }: Setup = {}) {
  const parts = {
    execute: vi.fn(async () => ({ output })),
    ask: vi.fn(async () => goodAnswer),
    previewAndApply: vi.fn(async () => ({ applied: true, previews: [] })),
    folder: { uri: 'file:///one' },
    snapshot: vi.fn(async ({ path }: { path: string }) => {
      const text = files[path];
      return text === undefined ? { kind: 'missing' } : { kind: 'file', text };
    }),
  };
  registerMergeConflicts({
    studio: {
      git: { execute: parts.execute },
      files: {
        snapshot: parts.snapshot,
        uriFor: vi.fn(async (_root: string, path: string) => path),
      },
    },
    models: { ask: parts.ask },
    safeEdits: { previewAndApply: parts.previewAndApply },
    configuration: { read: () => ({ exclude: ['dist/**'] }) },
    workspaceScope: { selectedFolder: () => parts.folder },
    logger: { warn: vi.fn() },
  } as unknown as FeatureHost);
  return parts;
}

async function run(): Promise<void> {
  await host.commands.get('clawAI.resolveMergeConflicts')?.();
}

beforeEach(() => {
  vi.resetAllMocks();
  host.commands.clear();
  host.cancel.now = false;
  host.workspace.isTrusted = true;
  host.workspace.fs.stat.mockResolvedValue({ size: 100 });
  host.window.showInformationMessage.mockImplementation(
    async (_message: string, options?: { modal?: boolean }, button?: string) =>
      options?.modal === true ? button : undefined,
  );
  // The count of questions is asked first; this person says yes.
  host.window.showWarningMessage.mockImplementation(
    async (_message: string, options?: { modal?: boolean }, button?: string) =>
      options?.modal === true ? button : undefined,
  );
  host.window.withProgress.mockImplementation(
    async (_options: unknown, task: (progress: unknown, token: unknown) => Promise<unknown>) =>
      task(
        { report: vi.fn() },
        {
          isCancellationRequested: host.cancel.now,
          onCancellationRequested: () => ({ dispose: vi.fn() }),
        },
      ),
  );
});

describe('registerMergeConflicts', () => {
  it('proposes, shows the reasons and applies through the reviewed edit path', async () => {
    const parts = setup();

    await run();

    expect(parts.execute).toHaveBeenCalledOnce();
    expect(parts.execute).toHaveBeenCalledWith(
      expect.objectContaining({ operation: 'conflicts' }),
      expect.anything(),
    );
    expect(parts.previewAndApply).toHaveBeenCalledWith({
      summary: 'Resolve merge conflicts in 1 file',
      files: [{ path: 'src/a.ts', operation: 'update', content: 'ours\ntheirs\nend\n' }],
    });
    const detail = host.window.showInformationMessage.mock.calls[0]?.[1]?.detail;
    expect(detail).toContain('src/a.ts:1 - kept both');
    expect(detail).toContain('low confidence, check this one');
    expect(detail).not.toContain('](');
  });

  it('changes nothing when the reasons are not accepted', async () => {
    const parts = setup();
    host.window.showInformationMessage.mockResolvedValue(undefined);

    await run();

    expect(parts.previewAndApply).not.toHaveBeenCalled();
  });

  it('names the files that need a manual resolution', async () => {
    const parts = setup();
    parts.ask.mockResolvedValue('I think you should keep both.');

    await run();

    expect(host.window.showWarningMessage).toHaveBeenCalledWith(
      '1 file(s) need a manual resolution: src/a.ts (no usable answer from the model)',
    );
    expect(parts.previewAndApply).not.toHaveBeenCalled();
  });

  it('honours the exclude setting and .clawai/ignore', async () => {
    const parts = setup({
      output: 'dist/a.js\nprivate/b.ts\n',
      files: { '.clawai/ignore': '# mine\nprivate/**\n', 'dist/a.js': conflicted },
    });

    await run();

    expect(parts.ask).not.toHaveBeenCalled();
    expect(host.window.showWarningMessage.mock.calls[0]?.[0]).toContain('excluded from context');
  });

  it('does not read a file over the size limit', async () => {
    const parts = setup();
    host.workspace.fs.stat.mockResolvedValue({ size: 2_000_001 });

    await run();

    expect(parts.ask).not.toHaveBeenCalled();
    expect(host.window.showWarningMessage.mock.calls[0]?.[0]).toContain('too large');
  });

  it('does nothing in an untrusted workspace', async () => {
    const parts = setup();
    host.workspace.isTrusted = false;

    await run();

    expect(parts.execute).not.toHaveBeenCalled();
  });

  it('stops without a change when cancelled', async () => {
    const parts = setup();
    host.cancel.now = true;

    await run();

    expect(parts.ask).not.toHaveBeenCalled();
    expect(host.window.showInformationMessage).toHaveBeenCalledWith(
      'Resolving merge conflicts was cancelled. No file was changed.',
    );
  });

  it('refuses to apply to another folder than the one it reviewed', async () => {
    const parts = setup();
    parts.ask.mockImplementation(async () => {
      parts.folder.uri = 'file:///two';
      return goodAnswer;
    });

    await run();

    expect(parts.previewAndApply).not.toHaveBeenCalled();
    expect(host.window.showErrorMessage).toHaveBeenCalledOnce();
  });

  it('reports a failing model and can run again', async () => {
    const parts = setup();
    parts.ask.mockRejectedValueOnce(new Error('offline'));

    await run();
    expect(host.window.showErrorMessage).toHaveBeenCalledWith(
      'Could not resolve merge conflicts: offline',
    );

    await run();
    expect(parts.previewAndApply).toHaveBeenCalledOnce();
  });

  it('runs one review at a time', async () => {
    const parts = setup();

    await Promise.all([run(), run()]);

    expect(parts.execute).toHaveBeenCalledOnce();
    expect(host.window.showInformationMessage).toHaveBeenCalledWith(
      'Merge conflicts are already being resolved.',
    );
  });
});

describe('the count of questions is asked before the first one', () => {
  it('asks no model question and changes nothing when the person says no', async () => {
    const parts = setup();
    host.window.showWarningMessage.mockResolvedValue(undefined);

    await run();

    expect(host.window.showWarningMessage).toHaveBeenCalledWith(
      'Ask the model 1 question(s) to resolve these conflicts?',
      expect.objectContaining({ modal: true }),
      'Continue',
    );
    expect(parts.ask).not.toHaveBeenCalled();
    expect(parts.previewAndApply).not.toHaveBeenCalled();
    expect(host.window.showInformationMessage).toHaveBeenCalledWith(
      'Nothing was asked. No file was changed.',
    );
  });

  it('does not ask when no file can be sent, because nothing would be spent', async () => {
    const parts = setup({ files: { 'src/a.ts': 'no markers' } });

    await run();

    expect(host.window.showWarningMessage).not.toHaveBeenCalledWith(
      expect.stringContaining('question(s)'),
      expect.anything(),
      expect.anything(),
    );
    expect(parts.ask).not.toHaveBeenCalled();
  });
});
