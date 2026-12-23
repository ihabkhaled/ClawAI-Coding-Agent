import type * as vscode from 'vscode';

export interface CheckedFile {
  /** Relative to the selected folder, with forward slashes. */
  readonly path: string;
  readonly uri: vscode.Uri;
  /** The text with secrets masked; line numbers are the file's own. */
  readonly lines: readonly string[];
}

/** What a feature needs from `CheckedFiles`; nothing for a file that may not be read. */
export interface CheckedFileReader {
  mayRead(relativePath: string): Promise<boolean>;
  read(relativePath: string): Promise<CheckedFile | undefined>;
}
