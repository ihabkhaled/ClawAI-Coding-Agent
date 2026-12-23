import { randomUUID } from 'node:crypto';

import * as vscode from 'vscode';

const SIDE_ANSWER_SCHEME = 'clawai-side-answer';

/** Answers open in a tab now. The provider exists only while there is one. */
const openAnswers = new Map<string, string>();
let registration: vscode.Disposable | undefined;

function release(uri: vscode.Uri): void {
  if (!openAnswers.delete(uri.toString()) || openAnswers.size > 0) return;
  registration?.dispose();
  registration = undefined;
}

function register(): vscode.Disposable {
  return vscode.Disposable.from(
    vscode.workspace.registerTextDocumentContentProvider(SIDE_ANSWER_SCHEME, {
      provideTextDocumentContent: (requested) => openAnswers.get(requested.toString()) ?? '',
    }),
    vscode.workspace.onDidCloseTextDocument((document) => {
      release(document.uri);
    }),
  );
}

/**
 * Shows a side answer beside the editor, read-only.
 *
 * A virtual document rather than an untitled one: it cannot be edited, and
 * closing it never asks whether to save.
 */
export async function openSideAnswer(markdown: string): Promise<void> {
  const uri = vscode.Uri.from({
    scheme: SIDE_ANSWER_SCHEME,
    path: `/${randomUUID()}/${vscode.l10n.t('ClawAI side answer')}.md`,
  });
  openAnswers.set(uri.toString(), markdown);
  registration ??= register();
  try {
    const document = await vscode.workspace.openTextDocument(uri);
    await vscode.window.showTextDocument(document, {
      preview: false,
      viewColumn: vscode.ViewColumn.Beside,
    });
  } catch (error: unknown) {
    release(uri);
    throw error;
  }
}
