import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({
  workspace: { getConfiguration: () => ({ inspect: () => undefined }) },
}));
vi.mock('../../src/infrastructure/vscode-private-files', () => ({
  editorPrivateGuard: () => ({
    assertAllowed: (path: string) => {
      if (path.startsWith('private/')) throw new Error('kept private by .clawai/ignore');
    },
  }),
}));

import { VscodeFileCreationWorkspace } from '../../src/infrastructure/vscode-file-creation-workspace';

import type { VscodeFileTransactionAdapter } from '../../src/infrastructure/vscode-file-transaction-adapter';
import type { DeliveredArtifactSink } from '../../src/infrastructure/vscode-filesystem-tool-executor';
import type { FileTransactionService } from '../../src/services/file-transaction-service';

function workspace() {
  const uriFor = vi.fn(async () => {
    throw new Error('the file was reached');
  });
  const files = {
    rootUri: () => ({ scheme: 'file' }),
    uriFor,
  } as unknown as VscodeFileTransactionAdapter;
  const created = new VscodeFileCreationWorkspace(
    files,
    {} as unknown as FileTransactionService,
    {} as DeliveredArtifactSink,
    () => [],
  );
  return { created, uriFor };
}

describe('the text a create-file call reads as its source', () => {
  it('is never read from a file the user keeps private', async () => {
    const { created, uriFor } = workspace();

    await expect(created.readText('root', 'private/notes.md')).rejects.toThrow(/kept private/u);

    expect(uriFor).not.toHaveBeenCalled();
  });

  it('is read from an ordinary file', async () => {
    const { created, uriFor } = workspace();

    await expect(created.readText('root', 'docs/notes.md')).rejects.toThrow(/was reached/u);

    expect(uriFor).toHaveBeenCalledTimes(1);
  });
});
