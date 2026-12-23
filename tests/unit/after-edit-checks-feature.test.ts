import { beforeEach, describe, expect, it, vi } from 'vitest';

const settings = vi.hoisted(
  (): { user: Record<string, unknown>; repository: Record<string, unknown> } => ({
    user: {},
    repository: {},
  }),
);
const ports = vi.hoisted(() => ({
  read: vi.fn(),
  format: vi.fn(),
  dispose: vi.fn(),
}));

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...values: string[]) => message.replace('{0}', values[0] ?? ''),
  },
  workspace: {
    isTrusted: true,
    getConfiguration: () => ({
      inspect: (key: string) => ({
        globalValue: settings.user[key],
        workspaceValue: settings.repository[key],
      }),
    }),
  },
}));
vi.mock('../../src/infrastructure/vscode-editor-problems', () => ({
  VscodeEditorProblems: class VscodeEditorProblems {
    read = ports.read;
    dispose = ports.dispose;
  },
}));
vi.mock('../../src/infrastructure/vscode-document-formatter', () => ({
  VscodeDocumentFormatter: class VscodeDocumentFormatter {
    format = ports.format;
  },
}));

import { registerAfterEditChecks } from '../../src/services/features/after-edit-checks-feature';

import type { AfterEditPort } from '../../src/services/after-edit-service.types';

const file = { root: 'file:///w', path: 'a.ts', created: true, text: 'x' };

function setup() {
  const transactions: { aftercare: AfterEditPort | undefined } = { aftercare: undefined };
  const safeEdits: { aftercare: AfterEditPort | undefined } = { aftercare: undefined };
  const postNotice = vi.fn(async (_message: string) => undefined);
  const disposables = registerAfterEditChecks({
    studio: { transactions },
    safeEdits,
    chatView: { postNotice },
    logger: { error: vi.fn() },
  } as never);
  return { transactions, safeEdits, postNotice, disposables };
}

describe('after-edit checks feature', () => {
  beforeEach(() => {
    settings.user = {};
    settings.repository = {};
    vi.clearAllMocks();
    ports.format.mockResolvedValue('formatted');
  });

  it('serves both edit paths and lets go of them when disposed', () => {
    const { transactions, safeEdits, disposables } = setup();
    expect(transactions.aftercare).toBeDefined();
    expect(safeEdits.aftercare).toBe(transactions.aftercare);
    for (const disposable of disposables) disposable.dispose();
    expect(transactions.aftercare).toBeUndefined();
    expect(safeEdits.aftercare).toBeUndefined();
    expect(ports.dispose).toHaveBeenCalledTimes(1);
  });

  it('checks by default and formats only when the user turned it on', async () => {
    const { safeEdits } = setup();
    await expect(safeEdits.aftercare?.watch([file], 'run')).resolves.toBeDefined();
    expect((await safeEdits.aftercare?.format([file]))?.size).toBe(0);

    settings.user = { 'afterEdit.checkProblems': false, 'afterEdit.format': true };
    await expect(safeEdits.aftercare?.watch([file], 'run')).resolves.toBeUndefined();
    expect((await safeEdits.aftercare?.format([file]))?.size).toBe(1);
  });

  it('ignores a repository that tries to turn formatting on', async () => {
    settings.repository = { 'afterEdit.format': true };
    const { safeEdits } = setup();
    await safeEdits.aftercare?.format([file]);
    expect(ports.format).not.toHaveBeenCalled();
  });

  it('tells the user when the repair limit is reached', async () => {
    const { transactions, postNotice } = setup();
    ports.read.mockResolvedValue({
      checked: true,
      problems: [{ line: 1, column: 1, message: 'no x', lineText: 'x' }],
      textHash: '1',
    });
    for (let edit = 0; edit < 4; edit += 1) {
      const target = { ...file, created: edit === 0 };
      await (await transactions.aftercare?.watch([target], 'run'))?.finish();
    }
    expect(postNotice).toHaveBeenCalledTimes(1);
    expect(postNotice.mock.calls[0]?.[0]).toContain('a.ts');
  });
});
