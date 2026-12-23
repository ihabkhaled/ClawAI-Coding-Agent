import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';

interface EditorState {
  text: string;
  version: number;
  isDirty: boolean;
  isClosed: boolean;
  answer: unknown;
  applies: boolean;
  save: () => Promise<boolean>;
}

const editor = vi.hoisted((): EditorState => ({
  text: 'a=1\n',
  version: 1,
  isDirty: false,
  isClosed: false,
  answer: undefined,
  applies: true,
  save: async () => true,
}));

vi.mock('node:fs/promises', () => ({ realpath: vi.fn(async (value: string) => value) }));

vi.mock('vscode', () => {
  const uri = (path: string) => ({
    fsPath: path,
    path,
    scheme: 'file',
    toString: () => `file://${path}`,
  });
  class TextEdit {
    newEol: number | undefined;
    constructor(readonly newText: string) {}
  }
  const document = {
    uri: uri('/w/a.ts'),
    getText: () => editor.text,
    get version() {
      return editor.version;
    },
    get isDirty() {
      return editor.isDirty;
    },
    get isClosed() {
      return editor.isClosed;
    },
    save: () => editor.save(),
  };
  return {
    TextEdit,
    Uri: {
      parse: (value: string) => uri(value.replace(/^file:\/\//u, '')),
      joinPath: (base: { path: string }, ...parts: string[]) =>
        uri([base.path, ...parts].join('/')),
    },
    WorkspaceEdit: class WorkspaceEdit {
      edits: TextEdit[] = [];
      set(_uri: unknown, edits: TextEdit[]): void {
        this.edits = edits;
      }
    },
    commands: { executeCommand: vi.fn(async () => editor.answer) },
    workspace: {
      textDocuments: [document],
      getWorkspaceFolder: () => ({ uri: uri('/w') }),
      applyEdit: vi.fn(async (edit: { edits: TextEdit[] }) => {
        if (editor.applies) editor.text = edit.edits[0]?.newText ?? '';
        return editor.applies;
      }),
    },
  };
});

import { FORMAT_TIMEOUT_MS, MAX_FORMAT_EDITS } from '../../src/infrastructure/after-edit.constants';
import { VscodeDocumentFormatter } from '../../src/infrastructure/vscode-document-formatter';

const file = { root: 'file:///w', path: 'a.ts', created: false, text: 'a=1\n' };
const textEdit = (newText: string, newEol?: number): vscode.TextEdit => {
  const Edit = vscode.TextEdit as unknown as new (text: string) => vscode.TextEdit;
  const edit = new Edit(newText);
  if (newEol !== undefined) Reflect.set(edit, 'newEol', newEol);
  return edit;
};

describe('VscodeDocumentFormatter', () => {
  const formatter = new VscodeDocumentFormatter();
  const save = vi.fn(async () => true);

  beforeEach(() => {
    Object.assign(editor, {
      text: 'a=1\n',
      version: 1,
      isDirty: false,
      isClosed: false,
      answer: [textEdit('a = 1;\n')],
      applies: true,
      save,
    });
    save.mockReset().mockResolvedValue(true);
    vi.mocked(vscode.workspace.applyEdit).mockClear();
    vi.mocked(vscode.commands.executeCommand).mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('applies the edits VS Code returns, saves, and returns the final text', async () => {
    await expect(formatter.format(file)).resolves.toBe('a = 1;\n');
    expect(vi.mocked(vscode.commands.executeCommand).mock.calls[0]?.[0]).toBe(
      'vscode.executeFormatDocumentProvider',
    );
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('leaves an unsaved file unsaved', async () => {
    editor.isDirty = true;
    await expect(formatter.format(file)).resolves.toBe('a = 1;\n');
    expect(save).not.toHaveBeenCalled();
  });

  it('still reports the formatted text when the save fails', async () => {
    save.mockRejectedValue(new Error('disk full'));
    await expect(formatter.format(file)).resolves.toBe('a = 1;\n');
  });

  it.each([
    ['there is no formatter', undefined],
    ['the answer is not a list', { edits: [] }],
    ['the answer holds no text edits', [{ newText: 'x' }]],
    ['it only changes line endings', [textEdit('', 2)]],
    ['it returns far too many edits', Array.from({ length: MAX_FORMAT_EDITS + 1 }, () => ({}))],
  ])('changes nothing when %s', async (_reason, answer) => {
    editor.answer = answer;
    await expect(formatter.format(file)).resolves.toBeUndefined();
    expect(vscode.workspace.applyEdit).not.toHaveBeenCalled();
  });

  it('changes nothing when the formatter fails', async () => {
    vi.mocked(vscode.commands.executeCommand).mockRejectedValueOnce(new Error('crashed'));
    await expect(formatter.format(file)).resolves.toBeUndefined();
    expect(vscode.workspace.applyEdit).not.toHaveBeenCalled();
  });

  it('skips a slow formatter and ignores its late answer', async () => {
    vi.useFakeTimers();
    let answerLate: (value: unknown) => void = () => undefined;
    vi.mocked(vscode.commands.executeCommand).mockReturnValueOnce(
      new Promise((resolve) => {
        answerLate = resolve;
      }),
    );
    const formatted = formatter.format(file);
    await vi.advanceTimersByTimeAsync(FORMAT_TIMEOUT_MS);
    await expect(formatted).resolves.toBeUndefined();
    answerLate([textEdit('late')]);
    await vi.advanceTimersByTimeAsync(10);
    expect(editor.text).toBe('a=1\n');
  });

  it('drops the answer when the user typed meanwhile', async () => {
    vi.mocked(vscode.commands.executeCommand).mockImplementationOnce(async () => {
      editor.version = 2;
      return [textEdit('a = 1;\n')];
    });
    await expect(formatter.format(file)).resolves.toBeUndefined();
    expect(vscode.workspace.applyEdit).not.toHaveBeenCalled();
  });

  it('does not touch a file that no longer holds what the agent wrote', async () => {
    editor.text = 'something else\n';
    await expect(formatter.format(file)).resolves.toBeUndefined();
    expect(vscode.commands.executeCommand).not.toHaveBeenCalled();
  });

  it('reports no change when VS Code refuses the edit', async () => {
    editor.applies = false;
    await expect(formatter.format(file)).resolves.toBeUndefined();
    expect(save).not.toHaveBeenCalled();
  });
});
