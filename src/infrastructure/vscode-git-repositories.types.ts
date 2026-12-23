import type * as vscode from 'vscode';

/** The part of a repository of VS Code's built-in Git extension that is used here. */
export interface GitRepositoryView {
  readonly rootUri: vscode.Uri;
  /** The message box of this repository in the Source Control view. */
  readonly inputBox: { value: string };
  readonly ui: { readonly selected: boolean };
}

export interface GitExtensionExports {
  readonly enabled: boolean;
  getAPI(version: 1): { readonly repositories: readonly GitRepositoryView[] };
}
