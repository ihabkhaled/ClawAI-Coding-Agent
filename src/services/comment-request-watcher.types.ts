import type { CommentRequest } from '../core/comment-request.types';
import type { TextSpan } from '../core/typed-text.types';
import type * as vscode from 'vscode';

/** What the user typed into one open document. */
export interface TypedDocument {
  /** Offsets depend on it, so a change of line endings forgets the document. */
  readonly eol: vscode.EndOfLine;
  /** Typed since the file was opened. */
  typed: TextSpan[];
  /** Typed since the user last saved it. */
  fresh: TextSpan[];
}

/** One inserted character that waits for the editor to say it came from the keyboard. */
export interface PendingCharacter {
  readonly key: string;
  readonly span: TextSpan;
}

export interface SavedCommentRequests {
  readonly uri: vscode.Uri;
  /** The text that was saved, because the document can change while the user is asked. */
  readonly text: string;
  readonly requests: readonly CommentRequest[];
}
