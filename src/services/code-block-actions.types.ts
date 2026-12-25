import type { SafeEditService } from './safe-edit-service';
import type { SessionControlPort } from './session-control.types';
import type { WorkspaceScopeService } from './workspace-scope-service';
import type * as vscode from 'vscode';

export interface CodeBlockActionDependencies {
  readonly scope: Pick<WorkspaceScopeService, 'owns' | 'relativePath' | 'selectedFolder'>;
  readonly safeEdits: Pick<SafeEditService, 'previewAndApply'>;
  /** The review to use when the answer's conversation holds web text; absent keeps the usual one. */
  readonly webTextReview?: () => SessionControlPort | undefined;
}

/** Where the user last had the cursor in a workspace file. */
export interface CaretSnapshot {
  readonly document: vscode.TextDocument;
  readonly selection: vscode.Selection;
  /** The document's version when it was read; the position is only good for that text. */
  readonly version: number;
}

export interface CodeBlockFilePick extends vscode.QuickPickItem {
  /** Absent for "choose another file". */
  readonly uri?: vscode.Uri;
}

export interface CodeBlockModePick extends vscode.QuickPickItem {
  readonly mode: 'append' | 'replace';
}
