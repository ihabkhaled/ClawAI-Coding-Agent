import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';

const editor = vi.hoisted(() => ({
  documents: [] as { uri: { toString(): string }; isDirty: boolean; getText(): string }[],
}));

vi.mock('vscode', () => {
  const registration = { dispose: () => undefined };
  return {
    EventEmitter: class {
      readonly event = () => registration;
    },
    Uri: {
      from: ({ scheme, path }: { scheme: string; path: string }) => ({
        scheme,
        path,
        toString: () => `${scheme}:${path}`,
      }),
    },
    commands: { executeCommand: vi.fn(async () => undefined) },
    l10n: { t: (message: string) => message },
    workspace: {
      registerFileSystemProvider: () => registration,
      registerTextDocumentContentProvider: () => registration,
      get textDocuments() {
        return editor.documents;
      },
    },
  };
});

import { DiffPreviewProvider } from '../../src/views/diff-preview-provider';

async function openDraft(provider: DiffPreviewProvider, text: string, isDirty: boolean) {
  await provider.show();
  const uri = vi.mocked(vscode.commands.executeCommand).mock.calls.at(-1)?.[2] as {
    toString(): string;
  };
  editor.documents = [{ uri, isDirty, getText: () => text }];
}

describe('DiffPreviewProvider corrections', () => {
  beforeEach(() => {
    editor.documents = [];
  });

  it('reports a pane the reviewer typed in', async () => {
    const provider = new DiffPreviewProvider();
    provider.stage([{ path: 'a.ts', before: 'a\n', after: 'b\n' }]);
    await openDraft(provider, 'corrected\n', true);
    expect([...provider.edits()]).toEqual([['a.ts', 'corrected\n']]);
  });

  it('does not take the editor showing other line endings for a correction', async () => {
    const provider = new DiffPreviewProvider();
    provider.stage([{ path: 'a.ts', before: 'a\n', after: 'b\r\nc\n' }]);
    await openDraft(provider, 'b\r\nc\r\n', false);
    expect(provider.edits().size).toBe(0);
  });

  it('does not take a lost byte order mark for a correction', () => {
    const provider = new DiffPreviewProvider();
    provider.stage([{ path: 'a.ts', before: null, after: '\uFEFFb\n' }]);
    expect(provider.edits().size).toBe(0);
  });
});
