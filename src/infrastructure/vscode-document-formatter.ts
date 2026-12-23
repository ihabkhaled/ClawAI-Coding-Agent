import * as vscode from 'vscode';

import { FORMAT_TIMEOUT_MS, MAX_FORMAT_EDITS } from './after-edit.constants';
import { openQuietly, targetUri } from './vscode-quiet-document';

import type { WrittenFile } from '../core/after-edit-checks.types';
import type { DocumentFormatterPort } from '../services/after-edit-service.types';

const withoutReturns = (text: string): string => text.replaceAll('\r\n', '\n');

/** The answer, or nothing when it fails, takes too long or the run is cancelled. */
function inTime<T>(answer: Thenable<T>, signal?: AbortSignal): Promise<T | undefined> {
  return new Promise((resolve) => {
    const finish = (value: T | undefined): void => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', giveUp);
      resolve(value);
    };
    const giveUp = (): void => {
      finish(undefined);
    };
    const timer = setTimeout(giveUp, FORMAT_TIMEOUT_MS);
    signal?.addEventListener('abort', giveUp, { once: true });
    answer.then(finish, giveUp);
  });
}

/** Text edits only: a change of line endings would keep undo from restoring the exact original. */
function usableEdits(answer: unknown): vscode.TextEdit[] {
  if (!Array.isArray(answer) || answer.length > MAX_FORMAT_EDITS) return [];
  return answer.filter(
    (edit): edit is vscode.TextEdit => edit instanceof vscode.TextEdit && edit.newEol === undefined,
  );
}

async function saveQuietly(document: vscode.TextDocument): Promise<void> {
  try {
    await document.save();
  } catch {
    // The text is in the editor and unsaved, which the user can see and fix.
  }
}

/**
 * Formats a file with a formatter the user installed in VS Code.
 *
 * It asks VS Code for the edits and applies them itself, so an answer that comes
 * too late, or after the user typed, is dropped and never lands on newer text.
 * No program is started from here and no name is read from the repository.
 */
export class VscodeDocumentFormatter implements DocumentFormatterPort {
  async format(file: WrittenFile, signal?: AbortSignal): Promise<string | undefined> {
    const document = await openQuietly(targetUri(file));
    if (document === undefined || signal?.aborted === true) return undefined;
    const written = document.getText();
    if (withoutReturns(written) !== withoutReturns(file.text)) return undefined;
    const { version, isDirty } = document;
    const edits = usableEdits(
      await inTime(
        vscode.commands.executeCommand('vscode.executeFormatDocumentProvider', document.uri),
        signal,
      ),
    );
    if (edits.length === 0 || document.version !== version || document.isClosed) return undefined;
    const change = new vscode.WorkspaceEdit();
    change.set(document.uri, edits);
    if (!(await vscode.workspace.applyEdit(change))) return undefined;
    // One edit path saves and the other leaves the file unsaved; formatting changes neither.
    if (!isDirty) await saveQuietly(document);
    const text = document.getText();
    return text === written ? undefined : text;
  }
}
