import type * as vscode from 'vscode';

/** Resolves a finding's workspace-relative path to the URI the editor opens. */
export interface ReviewProblemsUriResolver {
  resolve(relativePath: string): vscode.Uri;
}
