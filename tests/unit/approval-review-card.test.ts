import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

const executed = vi.hoisted(() => vi.fn());

vi.mock('vscode', () => ({
  commands: { executeCommand: executed },
  l10n: { t: (message: string) => message },
  workspace: {
    textDocuments: [],
    registerTextDocumentContentProvider: () => ({ dispose: () => undefined }),
    registerFileSystemProvider: () => ({ dispose: () => undefined }),
  },
  EventEmitter: class {
    readonly event = () => ({ dispose: () => undefined });
    readonly fire = vi.fn();
    readonly dispose = vi.fn();
  },
  Uri: { from: (parts: { path: string }) => ({ ...parts, toString: () => parts.path }) },
}));

import { DiffPreviewProvider } from '../../src/views/diff-preview-provider';

describe('reviewing from an approval card', () => {
  it('reports that there is nothing to show when the change was staged empty', async () => {
    const provider = new DiffPreviewProvider();
    provider.stage([]);

    expect(await provider.show()).toBe(false);
    expect(executed).not.toHaveBeenCalled();
  });

  it('keeps the answers in view', () => {
    const css = readFileSync(resolve(process.cwd(), 'media/chat.css'), 'utf8');

    expect(css).toMatch(/#approvalPanel \.approval-actions \{\s+position: sticky;/u);
  });
});
