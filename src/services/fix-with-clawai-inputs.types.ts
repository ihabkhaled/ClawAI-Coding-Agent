import type * as vscode from 'vscode';

/** Workspace-relative and forward-slashed; undefined for a file outside the selected folder. */
export type RelativePathOf = (uri: vscode.Uri) => string | undefined;

/** Printed text that contains a failure, from a terminal or an output channel. */
export interface FailureOutput {
  readonly text: string;
  /** What produced it: the command line, or the output channel. */
  readonly label: string;
  /** Folders a relative path in the text may start from, tried in order. */
  readonly roots: readonly vscode.Uri[];
}
