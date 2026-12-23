import * as vscode from 'vscode';

import { findCommentRequests } from '../core/comment-request';
import { COMMENT_REQUEST_MARKER_LENGTH } from '../core/comment-request.constants';
import { addSpan, moveSpans } from '../core/typed-text';

import type { TextSpan } from '../core/typed-text.types';
import type {
  PendingCharacter,
  SavedCommentRequests,
  TypedDocument,
} from './comment-request-watcher.types';

function isFocusedDocument(document: vscode.TextDocument): boolean {
  return (
    vscode.window.state.focused &&
    vscode.window.activeTextEditor?.document.uri.toString() === document.uri.toString()
  );
}

/** The span of a change that looks like one key press, or undefined for anything larger. */
function typedCharacter(event: vscode.TextDocumentChangeEvent): TextSpan | undefined {
  const [change] = event.contentChanges;
  if (change === undefined || event.contentChanges.length !== 1) return undefined;
  if (event.reason !== undefined || Array.from(change.text).length !== 1) return undefined;
  if (/[\r\n]/u.test(change.text)) return undefined;
  if (event.document.uri.scheme !== 'file' || !isFocusedDocument(event.document)) return undefined;
  return { start: change.rangeOffset, end: change.rangeOffset + change.text.length };
}

/**
 * Reports a comment marker only when the user typed it and then saved.
 *
 * It follows changes and never searches a file for markers. A character counts
 * as typed when three things agree: the change is one character, it is in the
 * focused editor, and the editor then reports that the caret moved behind it
 * because of the keyboard. A git pull, a checkout, a file changed on disk, an
 * agent edit, a formatter, a paste, a completion, undo and redo each miss at
 * least one, and text they write is cut out of what counts as typed.
 */
export class CommentRequestWatcher implements vscode.Disposable {
  private readonly documents = new Map<string, TypedDocument>();
  private readonly manualSaves = new Set<string>();
  private readonly subscriptions: readonly vscode.Disposable[];
  private pending: PendingCharacter | undefined;

  constructor(private readonly report: (saved: SavedCommentRequests) => void) {
    this.subscriptions = [
      vscode.workspace.onDidChangeTextDocument((event) => {
        this.changed(event);
      }),
      vscode.window.onDidChangeTextEditorSelection((event) => {
        this.caretMoved(event);
      }),
      vscode.workspace.onWillSaveTextDocument(({ document, reason }) => {
        // An automatic save can fall in the middle of a sentence.
        const key = document.uri.toString();
        if (reason === vscode.TextDocumentSaveReason.Manual) this.manualSaves.add(key);
        else this.manualSaves.delete(key);
      }),
      vscode.workspace.onDidSaveTextDocument((document) => {
        this.saved(document);
      }),
      vscode.workspace.onDidCloseTextDocument(({ uri }) => {
        this.documents.delete(uri.toString());
        this.manualSaves.delete(uri.toString());
      }),
    ];
  }

  dispose(): void {
    for (const subscription of this.subscriptions) subscription.dispose();
    this.documents.clear();
    this.manualSaves.clear();
    this.pending = undefined;
  }

  private changed(event: vscode.TextDocumentChangeEvent): void {
    const key = event.document.uri.toString();
    const known = this.documents.get(key);
    if (known !== undefined && known.eol !== event.document.eol) this.documents.delete(key);
    // Also raised, with no change, when only the unsaved state changed.
    if (event.contentChanges.length === 0) return;
    this.moveKnown(key, event.contentChanges);
    const span = typedCharacter(event);
    this.pending = span === undefined ? undefined : { key, span };
  }

  private moveKnown(key: string, changes: readonly vscode.TextDocumentContentChangeEvent[]): void {
    const document = this.documents.get(key);
    if (document === undefined) return;
    // Every offset is in the text before the event, so the last change goes first.
    for (const change of [...changes].sort((left, right) => right.rangeOffset - left.rangeOffset)) {
      const replacement = {
        offset: change.rangeOffset,
        removed: change.rangeLength,
        inserted: change.text.length,
      };
      document.typed = moveSpans(document.typed, replacement);
      document.fresh = moveSpans(document.fresh, replacement);
    }
  }

  private caretMoved(event: vscode.TextEditorSelectionChangeEvent): void {
    // A second editor on the same file reports its own caret; it says nothing about the key.
    if (this.pending === undefined || event.textEditor !== vscode.window.activeTextEditor) return;
    const { key, span } = this.pending;
    this.pending = undefined;
    const { document } = event.textEditor;
    const [selection] = event.selections;
    if (
      event.kind !== vscode.TextEditorSelectionChangeKind.Keyboard ||
      event.selections.length !== 1 ||
      selection?.isEmpty !== true ||
      document.uri.toString() !== key ||
      document.offsetAt(selection.active) !== span.end
    ) {
      return;
    }
    const known = this.documents.get(key) ?? { eol: document.eol, typed: [], fresh: [] };
    known.typed = addSpan(known.typed, span);
    known.fresh = addSpan(known.fresh, span);
    this.documents.set(key, known);
  }

  private saved(document: vscode.TextDocument): void {
    const key = document.uri.toString();
    if (!this.manualSaves.delete(key)) return;
    const known = this.documents.get(key);
    if (known === undefined) return;
    const { fresh, typed } = known;
    // Forgotten before anything starts: one marker is looked at once, whatever happens next.
    known.fresh = [];
    if (!fresh.some(({ start, end }) => end - start >= COMMENT_REQUEST_MARKER_LENGTH)) return;
    const text = document.getText();
    const requests = findCommentRequests(text, document.languageId, fresh, typed);
    if (requests.length > 0) this.report({ uri: document.uri, text, requests });
  }
}
