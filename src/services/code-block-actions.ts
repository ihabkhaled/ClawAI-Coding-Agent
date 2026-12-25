import * as vscode from 'vscode';

import { CODE_BLOCK_MAX_FILE_LENGTH } from '../core/chat-navigation.constants';
import {
  codeBlockTarget,
  fileOfCode,
  textWithAppendedCode,
  textWithInsertedCode,
} from '../core/code-block-target';
import { isSafeRelativeWorkspacePath, normalizeWorkspacePath } from '../core/workspace-path-policy';

import type { CodeBlockRequest } from '../core/chat-navigation-message';
import type {
  CaretSnapshot,
  CodeBlockActionDependencies,
  CodeBlockFilePick,
  CodeBlockModePick,
} from './code-block-actions.types';

function lineEndingOf(document: vscode.TextDocument): string {
  return document.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n';
}

function warn(message: string): void {
  void vscode.window.showWarningMessage(message);
}

async function exists(uri: vscode.Uri): Promise<boolean> {
  try {
    await vscode.workspace.fs.stat(uri);
    return true;
  } catch {
    // Unreadable counts as absent: the reviewed write refuses to overwrite a file it creates.
    return false;
  }
}

/**
 * What the buttons on a code block do. The code comes from a model, so nothing is written here:
 * every change to a file is an edit plan handed to `SafeEditService`, with its trust check, path
 * guards, review and undo.
 */
export class CodeBlockActions implements vscode.Disposable {
  private caret: CaretSnapshot | undefined;
  private busy = false;
  private readonly listeners: readonly vscode.Disposable[];

  constructor(private readonly dependencies: CodeBlockActionDependencies) {
    this.remember(vscode.window.activeTextEditor);
    this.listeners = [
      vscode.window.onDidChangeActiveTextEditor((editor) => {
        this.remember(editor);
      }),
      vscode.window.onDidChangeTextEditorSelection(({ textEditor }) => {
        this.remember(textEditor);
      }),
    ];
  }

  dispose(): void {
    for (const listener of this.listeners) listener.dispose();
  }

  /** One action at a time, so a double click does not ask twice. */
  async run(request: CodeBlockRequest): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      await this.perform(request);
    } finally {
      this.busy = false;
    }
  }

  private async perform({ action, code, info }: CodeBlockRequest): Promise<void> {
    if (action === 'open') {
      await this.open(code, info);
      return;
    }
    if (!vscode.workspace.isTrusted) {
      warn(vscode.l10n.t('Trust this workspace to put code from an answer into a file.'));
      return;
    }
    if (action === 'insert') await this.insert(code);
    else if (action === 'apply') await this.apply(code, info);
    else await this.save(code, info);
  }

  /** The chat tab takes the focus, and may cover the file, so the last cursor is kept. */
  private remember(editor: vscode.TextEditor | undefined): void {
    if (editor === undefined) return;
    const { document, selection } = editor;
    if (vscode.workspace.getWorkspaceFolder(document.uri) === undefined) return;
    this.caret = { document, selection, version: document.version };
  }

  private currentCaret(): CaretSnapshot | undefined {
    const uri = this.caret?.document.uri.toString();
    this.remember(
      vscode.window.activeTextEditor ??
        vscode.window.visibleTextEditors.find((editor) => editor.document.uri.toString() === uri),
    );
    const { caret } = this;
    if (caret === undefined || caret.document.isClosed) return undefined;
    // Changed while the chat covered it: the remembered place may be another place now.
    return caret.document.version === caret.version ? caret : undefined;
  }

  private async insert(code: string): Promise<void> {
    const caret = this.currentCaret();
    if (caret === undefined) {
      warn(
        vscode.l10n.t(
          'Open the file where the code should go, place the cursor there, and try again.',
        ),
      );
      return;
    }
    const { document, selection } = caret;
    const content = textWithInsertedCode(
      document.getText(),
      { start: document.offsetAt(selection.start), end: document.offsetAt(selection.end) },
      code,
      lineEndingOf(document),
    );
    await this.edit(this.dependencies.scope.relativePath(document.uri), 'update', content);
  }

  private async apply(code: string, info: string): Promise<void> {
    const uri = await this.pickFile(codeBlockTarget(info).path);
    if (uri === undefined) return;
    const path = this.dependencies.scope.relativePath(uri);
    const picked = await vscode.window.showQuickPick<CodeBlockModePick>(
      [
        { label: vscode.l10n.t('Add to the end of the file'), mode: 'append' },
        {
          label: vscode.l10n.t('Replace the whole file'),
          detail: vscode.l10n.t('Everything the file holds now is replaced by this code.'),
          mode: 'replace',
        },
      ],
      { title: vscode.l10n.t('Apply the code to {0}', path) },
    );
    if (picked === undefined) return;
    const document = await vscode.workspace.openTextDocument(uri);
    const lineEnding = lineEndingOf(document);
    const content =
      picked.mode === 'replace'
        ? fileOfCode(code, lineEnding)
        : textWithAppendedCode(document.getText(), code, lineEnding);
    await this.edit(path, 'update', content);
  }

  /** Offers the file the code block names and the file being edited, then any other one. */
  private async pickFile(suggested: string | undefined): Promise<vscode.Uri | undefined> {
    const { scope } = this.dependencies;
    const title = vscode.l10n.t('Apply the code to a file');
    const likely = await this.likelyFiles(suggested);
    if (likely.length > 0) {
      const items: CodeBlockFilePick[] = likely.map((uri) => ({
        label: scope.relativePath(uri),
        uri,
      }));
      items.push({ label: vscode.l10n.t('Choose another file…') });
      const picked = await vscode.window.showQuickPick(items, { title });
      if (picked === undefined) return undefined;
      if (picked.uri !== undefined) return picked.uri;
    }
    const chosen = await vscode.window.showOpenDialog({
      canSelectMany: false,
      defaultUri: scope.selectedFolder().uri,
      title,
    });
    return chosen?.[0];
  }

  /** The file the code block names, when it exists, and the file being edited; each once. */
  private async likelyFiles(suggested: string | undefined): Promise<vscode.Uri[]> {
    const uris = new Map<string, vscode.Uri>();
    const named = suggested === undefined ? undefined : this.inFolder(suggested);
    if (named !== undefined && (await exists(named))) uris.set(named.toString(), named);
    const edited = (vscode.window.activeTextEditor?.document ?? this.caret?.document)?.uri;
    if (edited !== undefined && this.dependencies.scope.owns(edited)) {
      uris.set(edited.toString(), edited);
    }
    return [...uris.values()];
  }

  private async save(code: string, info: string): Promise<void> {
    const refused = vscode.l10n.t('ClawAI cannot write to that path.');
    const typed = await vscode.window.showInputBox({
      title: vscode.l10n.t('Save the code as a new file'),
      prompt: vscode.l10n.t('A path inside the selected workspace folder, such as src/example.ts'),
      value: codeBlockTarget(info).path ?? '',
      validateInput: (value) =>
        value.trim().length === 0 || isSafeRelativeWorkspacePath(value.trim())
          ? undefined
          : refused,
    });
    const path = normalizeWorkspacePath(typed?.trim() ?? '');
    if (path.length === 0) return;
    if (isSafeRelativeWorkspacePath(path) && (await exists(this.inFolder(path)))) {
      warn(vscode.l10n.t('{0} already exists. Use "Apply to a file" to change it.', path));
      return;
    }
    await this.edit(path, 'create', fileOfCode(code, '\n'));
  }

  private inFolder(path: string): vscode.Uri {
    const folder = this.dependencies.scope.selectedFolder().uri;
    return vscode.Uri.joinPath(folder, ...path.split('/'));
  }

  private async edit(path: string, operation: 'create' | 'update', content: string): Promise<void> {
    if (!isSafeRelativeWorkspacePath(path)) {
      warn(vscode.l10n.t('ClawAI cannot write to that path.'));
      return;
    }
    if (content.length > CODE_BLOCK_MAX_FILE_LENGTH) {
      warn(vscode.l10n.t('The file would be too large to review.'));
      return;
    }
    const { applied } = await this.dependencies.safeEdits.previewAndApply(
      {
        summary: vscode.l10n.t('Code from an answer: {0}', path),
        files: [{ path, operation, content }],
      },
      undefined,
      this.dependencies.webTextReview?.(),
    );
    void vscode.window.showInformationMessage(
      applied
        ? vscode.l10n.t('The code is in {0}. Check it, then save the file.', path)
        : vscode.l10n.t('No file was changed.'),
    );
  }

  private async open(code: string, info: string): Promise<void> {
    const { language } = codeBlockTarget(info);
    const installed = await vscode.languages.getLanguages();
    const document = await vscode.workspace.openTextDocument({
      content: code,
      ...(language !== undefined && installed.includes(language) ? { language } : {}),
    });
    await vscode.window.showTextDocument(document, {
      preview: false,
      viewColumn: vscode.ViewColumn.Beside,
    });
  }
}
