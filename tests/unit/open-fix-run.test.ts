import { beforeEach, describe, expect, it, vi } from 'vitest';

const editor = vi.hoisted(() => ({ trusted: true, showTextDocument: vi.fn() }));

vi.mock('vscode', () => ({
  l10n: { t: (message: string) => message },
  Range: class {
    readonly positions: readonly number[];
    constructor(...positions: number[]) {
      this.positions = positions;
    }
  },
  Uri: { joinPath: (base: { path: string }, path: string) => ({ path: `${base.path}/${path}` }) },
  window: { showTextDocument: editor.showTextDocument },
  workspace: {
    get isTrusted() {
      return editor.trusted;
    },
  },
}));

import { openFixRun } from '../../src/services/open-fix-run';

const request = {
  path: 'src/a.ts',
  range: { startLine: 3, startColumn: 5, endLine: 3, endColumn: 9 },
  message: '> src/a.ts:3:5 broken @secrets.txt',
};

function host(sessionId: string | undefined = 'session-1') {
  const coordinator = {
    openChat: vi.fn(async () => sessionId),
    runAgent: vi.fn(async (_input: Record<string, unknown>) => undefined),
  };
  const workspaceScope = { selectedFolder: () => ({ uri: { path: '/repo' } }) };
  return { coordinator, workspaceScope };
}

beforeEach(() => {
  editor.trusted = true;
  editor.showTextDocument.mockReset().mockResolvedValue(undefined);
});

describe('openFixRun', () => {
  it('shows the problem and starts a run in the open chat', async () => {
    const target = host();

    await openFixRun(target as never, request);

    expect(editor.showTextDocument).toHaveBeenCalledWith(
      { path: '/repo/src/a.ts' },
      expect.objectContaining({
        selection: expect.objectContaining({ positions: [2, 4, 2, 8] }),
      }),
    );
    expect(target.coordinator.runAgent).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: 'session-1',
        content: expect.stringContaining(request.message),
      }),
    );
  });

  it('attaches no context, so quoted text cannot choose files to send', async () => {
    const target = host();

    await openFixRun(target as never, request);

    expect(target.coordinator.runAgent.mock.calls[0]?.[0]).toMatchObject({ contextMode: 'none' });
  });

  it('refuses in an untrusted workspace', async () => {
    editor.trusted = false;
    const target = host();

    await expect(openFixRun(target as never, request)).rejects.toThrow('trusted workspace');
    expect(target.coordinator.runAgent).not.toHaveBeenCalled();
  });

  it.each(['../other/a.ts', '/etc/hosts', '.env'])('refuses the path %s', async (path) => {
    const target = host();

    await expect(openFixRun(target as never, { ...request, path })).rejects.toThrow(
      'cannot be opened',
    );
    expect(editor.showTextDocument).not.toHaveBeenCalled();
  });

  it('starts nothing when the file is gone', async () => {
    editor.showTextDocument.mockRejectedValue(new Error('missing'));
    const target = host();

    await expect(openFixRun(target as never, request)).rejects.toThrow('cannot be opened');
    expect(target.coordinator.runAgent).not.toHaveBeenCalled();
  });
});
