import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { registerScopedRules } from '../../src/services/features/scoped-rules-feature';
import { scopedRulesFor } from '../../src/services/scoped-rules-context';

import type { FeatureHost } from '../../src/services/feature-host.types';

interface PickItem {
  readonly label: string;
  readonly detail?: string;
  readonly entry?: { readonly path: string };
}

const editor = vi.hoisted(() => ({
  commands: new Map<string, () => Promise<void>>(),
  trusted: true,
  setting: { value: undefined as string | undefined },
  repository: { value: undefined as string | undefined },
  activeFile: undefined as string | undefined,
  info: vi.fn(),
  warning: vi.fn(),
  pick: vi.fn(),
  showDocument: vi.fn(),
}));

vi.mock('vscode', () => ({
  l10n: {
    t: (message: string, ...args: unknown[]) =>
      message.replace(/\{(\d+)\}/gu, (_, index: string) => String(args[Number(index)])),
  },
  QuickPickItemKind: { Separator: -1 },
  Uri: { joinPath: (base: string, ...parts: string[]) => [base, ...parts].join('/') },
  commands: {
    registerCommand: (id: string, run: () => Promise<void>) => {
      editor.commands.set(id, run);
      return { dispose: () => editor.commands.delete(id) };
    },
  },
  window: {
    get activeTextEditor() {
      return editor.activeFile === undefined ? undefined : { document: { uri: editor.activeFile } };
    },
    visibleTextEditors: [],
    showInformationMessage: editor.info,
    showWarningMessage: editor.warning,
    showQuickPick: editor.pick,
    showTextDocument: editor.showDocument,
  },
  workspace: {
    get isTrusted() {
      return editor.trusted;
    },
    workspaceFolders: undefined,
    getConfiguration: () => ({
      inspect: () => ({
        globalValue: editor.setting.value,
        workspaceValue: editor.repository.value,
      }),
    }),
  },
}));

let root = '';
let stored = new Map<string, unknown>();
let loadKnowledge = true;
let disposables: readonly { dispose(): unknown }[] = [];

function put(relative: string, content: string): void {
  const target = path.join(root, ...relative.split('/'));
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, content);
}

function host(): FeatureHost {
  const fake = {
    context: {
      workspaceState: {
        get: (key: string) => stored.get(key),
        update: (key: string, value: unknown) => {
          stored.set(key, value);
          return Promise.resolve();
        },
      },
    },
    configuration: { read: () => ({ loadKnowledge }) },
    workspaceScope: {
      selectedFolderPath: () => root,
      selectedFolder: () => ({ uri: root }),
      owns: () => true,
      relativePath: (uri: string) => uri,
    },
  };
  return fake as unknown as FeatureHost;
}

function start(): void {
  disposables = registerScopedRules(host());
}

function items(): readonly PickItem[] {
  const [first] = editor.pick.mock.calls as [readonly PickItem[]][];
  return first?.[0] ?? [];
}

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'clawai-rules-feature-'));
  stored = new Map();
  loadKnowledge = true;
  editor.trusted = true;
  editor.setting.value = undefined;
  editor.repository.value = undefined;
  editor.activeFile = 'docs/a.md';
  for (const mock of [editor.info, editor.warning, editor.pick, editor.showDocument]) {
    mock.mockReset().mockResolvedValue(undefined);
  }
  put('.clawai/rules/all.md', 'Everywhere rule');
  put('.clawai/rules/src.md', '---\npaths: src/**\n---\nSource rule');
});

afterEach(() => {
  for (const entry of disposables) entry.dispose();
  disposables = [];
  rmSync(root, { recursive: true, force: true });
});

describe('scoped rules feature: what a run reads', () => {
  it('gives a run the rules that fit the open file', () => {
    editor.activeFile = 'src/a.ts';
    start();
    const text = scopedRulesFor(root, 'hello');
    expect(text).toContain('Everywhere rule');
    expect(text).toContain('Source rule');
  });

  it('gives nothing when the user turned the rules off', () => {
    editor.setting.value = 'off';
    start();
    expect(scopedRulesFor(root, 'hello')).toBe('');
  });

  it('gives nothing in a folder that is not trusted', () => {
    editor.trusted = false;
    start();
    expect(scopedRulesFor(root, 'hello')).toBe('');
  });

  it('reads another agent only when the user allows other agents files', () => {
    put('.cursor/rules/c.mdc', '---\nalwaysApply: true\n---\nCursor rule');
    start();
    expect(scopedRulesFor(root, 'hello')).toContain('Cursor rule');
    editor.setting.value = 'clawai';
    expect(scopedRulesFor(root, 'hello')).not.toContain('Cursor rule');
    editor.setting.value = undefined;
    loadKnowledge = false;
    expect(scopedRulesFor(root, 'hello')).not.toContain('Cursor rule');
  });

  it('"all" is the default: other agents files are read when nothing is set', () => {
    put('.cursor/rules/c.mdc', '---\nalwaysApply: true\n---\nCursor rule');
    start();
    expect(scopedRulesFor(root, 'hello')).toContain('Cursor rule');
  });

  it('a repository cannot turn the rules off or narrow them, only the user can', () => {
    put('.cursor/rules/c.mdc', '---\nalwaysApply: true\n---\nCursor rule');
    start();
    editor.repository.value = 'off';
    expect(scopedRulesFor(root, 'hello')).toContain('Everywhere rule');
    editor.repository.value = 'clawai';
    expect(scopedRulesFor(root, 'hello')).toContain('Cursor rule');
  });

  it('turning the setting back from off brings the rules back, and dispose ends the source', () => {
    start();
    editor.setting.value = 'off';
    expect(scopedRulesFor(root, 'hello')).toBe('');
    editor.setting.value = 'all';
    expect(scopedRulesFor(root, 'hello')).toContain('Everywhere rule');
    for (const entry of disposables) entry.dispose();
    disposables = [];
    expect(scopedRulesFor(root, 'hello')).toBe('');
  });

  it('ignores a setting that is not one of the three choices', () => {
    editor.setting.value = 'everything';
    start();
    expect(scopedRulesFor(root, 'hello')).toContain('Everywhere rule');
  });
});

describe('scoped rules feature: the command', () => {
  it('registers one command and takes it away again', () => {
    start();
    expect([...editor.commands.keys()]).toEqual(['clawAI.showRulesInUse']);
    for (const entry of disposables) entry.dispose();
    expect(editor.commands.size).toBe(0);
  });

  it('lists the rules in use and the rules not in use, with a reason each', async () => {
    editor.activeFile = 'docs/a.md';
    start();
    await editor.commands.get('clawAI.showRulesInUse')?.();
    const shown = items();
    const used = shown.find((item) => item.entry?.path === '.clawai/rules/all.md');
    const unused = shown.find((item) => item.entry?.path === '.clawai/rules/src.md');
    expect(used?.detail).toBe('Used for every file.');
    expect(unused?.detail).toBe('Not used: it is for other files.');
    expect(shown.map((item) => item.label)).toContain('In use');
    expect(shown.map((item) => item.label)).toContain('Not in use');
  });

  it('turns one rule off for this workspace, and then reports it as turned off', async () => {
    start();
    editor.pick
      .mockResolvedValueOnce({
        label: 'x',
        entry: { path: '.clawai/rules/all.md', status: 'used' },
      })
      .mockResolvedValueOnce('Turn this rule off');
    await editor.commands.get('clawAI.showRulesInUse')?.();
    expect(stored.get('clawAI.scopedRules.disabled')).toEqual(['.clawai/rules/all.md']);
    expect(scopedRulesFor(root, 'hello')).not.toContain('Everywhere rule');
  });

  it('says so when there are no rule files', async () => {
    rmSync(path.join(root, '.clawai'), { recursive: true, force: true });
    start();
    await editor.commands.get('clawAI.showRulesInUse')?.();
    expect(editor.info).toHaveBeenCalledWith(expect.stringContaining('No rule files were found'));
    expect(editor.pick).not.toHaveBeenCalled();
  });

  it('says so when the rules are off or the folder is not trusted', async () => {
    editor.setting.value = 'off';
    start();
    await editor.commands.get('clawAI.showRulesInUse')?.();
    expect(editor.info).toHaveBeenCalledWith(expect.stringContaining('turned off'));
    editor.trusted = false;
    await editor.commands.get('clawAI.showRulesInUse')?.();
    expect(editor.warning).toHaveBeenCalledWith(expect.stringContaining('trust'));
    expect(editor.pick).not.toHaveBeenCalled();
  });
});
