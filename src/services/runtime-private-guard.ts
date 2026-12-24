import * as vscode from 'vscode';

import { editorPrivateGuard } from '../infrastructure/vscode-private-files';

import type { PrivateFileGuard } from '../core/private-files.types';

/** The private-file guard of the folder a run works in, asked each time; none when no folder is open. */
export function selectedFolderGuard(scope: {
  selectedFolderPath(): string | undefined;
}): () => PrivateFileGuard | undefined {
  return () => {
    const folder = scope.selectedFolderPath();
    return folder === undefined ? undefined : editorPrivateGuard(vscode.Uri.file(folder), 'tool');
  };
}

/** The private-file guard of one folder, for the editor's tools. */
export function folderToolGuard(root: string): PrivateFileGuard {
  return editorPrivateGuard(vscode.Uri.file(root), 'tool');
}
