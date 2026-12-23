import { beforeEach, describe, expect, it, vi } from 'vitest';

interface FakeUri {
  toString: () => string;
}
interface Provider {
  provideTextDocumentContent: (uri: FakeUri) => string;
}

const editor = vi.hoisted(() => {
  const state = {
    provider: undefined as unknown,
    close: undefined as unknown,
    disposed: 0,
    failShow: false,
    shown: [] as { uri: { toString: () => string }; text: string }[],
  };
  return state;
});

vi.mock('vscode', () => ({
  Disposable: {
    from: (...items: { dispose: () => void }[]) => ({
      dispose: () => {
        for (const item of items) item.dispose();
      },
    }),
  },
  Uri: {
    from: ({ scheme, path }: { scheme: string; path: string }) => ({
      toString: () => `${scheme}:${path}`,
    }),
  },
  ViewColumn: { Beside: -2 },
  l10n: { t: (message: string) => message },
  workspace: {
    registerTextDocumentContentProvider: (_scheme: string, provider: unknown) => {
      editor.provider = provider;
      return {
        dispose: () => {
          editor.disposed += 1;
        },
      };
    },
    onDidCloseTextDocument: (listener: unknown) => {
      editor.close = listener;
      return { dispose: () => undefined };
    },
    openTextDocument: async (uri: FakeUri) => ({
      uri,
      text: (editor.provider as Provider).provideTextDocumentContent(uri),
    }),
  },
  window: {
    showTextDocument: async (document: { uri: FakeUri; text: string }) => {
      if (editor.failShow) throw new Error('no editor');
      editor.shown.push(document);
    },
  },
}));

import { openSideAnswer } from '../../src/services/side-answer-document';

function closeAll(): void {
  for (const document of editor.shown.splice(0)) {
    (editor.close as (closed: { uri: FakeUri }) => void)(document);
  }
}

beforeEach(() => {
  closeAll();
  editor.disposed = 0;
  editor.failShow = false;
});

describe('openSideAnswer', () => {
  it('shows the answer through the read-only provider', async () => {
    await openSideAnswer('# Side question');

    expect(editor.shown[0]?.text).toBe('# Side question');
    expect(editor.shown[0]?.uri.toString()).toMatch(/^clawai-side-answer:.*\.md$/u);
  });

  it('forgets the answers and the provider once every tab is closed', async () => {
    await openSideAnswer('one');
    await openSideAnswer('two');
    const [first] = editor.shown;
    closeAll();

    expect(editor.disposed).toBe(1);
    expect(first).toBeDefined();
    if (first === undefined) return;
    expect((editor.provider as Provider).provideTextDocumentContent(first.uri)).toBe('');
  });

  it('keeps nothing when the editor cannot show it', async () => {
    editor.failShow = true;

    await expect(openSideAnswer('lost')).rejects.toThrow('no editor');
    expect(editor.disposed).toBe(1);
  });
});
