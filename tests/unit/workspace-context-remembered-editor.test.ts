import { beforeEach, describe, expect, it, vi } from 'vitest';

import { WorkspaceContextService } from '../../src/services/workspace-context-service';
import { testRuntimeConfiguration } from '../helpers/runtime-configuration';

const window = vi.hoisted((): { activeTextEditor: unknown; openTabs: string[] } => ({
  activeTextEditor: undefined,
  openTabs: [],
}));
vi.mock('node:fs/promises', () => ({ realpath: vi.fn(async (value: string) => value) }));
vi.mock('vscode', () => {
  class TabInputText {
    constructor(readonly uri: { toString(): string }) {}
  }
  return {
    TabInputText,
    l10n: { t: (message: string) => message },
    workspace: { isTrusted: true },
    window: {
      get activeTextEditor() {
        return window.activeTextEditor;
      },
      tabGroups: {
        get all() {
          const tabs = window.openTabs.map((path) => ({
            input: new TabInputText({ toString: () => path }),
          }));
          return [{ tabs }];
        },
      },
    },
  };
});

const PATH = '/ws/src/bug.ts';
const uri = { fsPath: PATH, path: PATH, scheme: 'file', toString: () => PATH };
const editor = {
  document: { uri, isClosed: false, getText: () => 'return value * 2;' },
  selection: { isEmpty: false, start: { line: 1 }, end: { line: 1 } },
};
const folder = { name: 'ws', uri: { fsPath: '/ws', path: '/ws', toString: () => '/ws' } };
const scope = {
  refresh: () => ({ selectedFolderKey: 'ws', selectedFolderName: 'ws' }),
  selectedFolder: () => folder,
  relativePath: () => 'src/bug.ts',
  owns: () => true,
};

describe('the editor behind a chat tab', () => {
  const service = () => new WorkspaceContextService(undefined, scope as never);

  beforeEach(() => {
    window.activeTextEditor = undefined;
    window.openTabs = [PATH];
  });

  it.each(['selection', 'file'] as const)('is still read for %s', async (mode) => {
    const context = service();
    context.noteEditor(editor as never);
    const collected = await context.collect(mode, testRuntimeConfiguration());
    expect(collected.files[0]?.path).toBe('src/bug.ts');
  });

  it('is not read once its file is closed', async () => {
    const context = service();
    context.noteEditor(editor as never);
    window.openTabs = [];
    await expect(context.collect('file', testRuntimeConfiguration())).rejects.toThrow(
      'Open a file before running this command.',
    );
  });

  it('keeps the last editor when the focus leaves for the chat', async () => {
    const context = service();
    context.noteEditor(editor as never);
    context.noteEditor(undefined);
    await expect(context.collect('file', testRuntimeConfiguration())).resolves.toBeDefined();
  });

  it('does not change what Smart chooses', () => {
    const context = service();
    context.noteEditor(editor as never);
    expect(context.readiness()).toMatchObject({ hasActiveFile: false, hasSelection: false });
  });
});
