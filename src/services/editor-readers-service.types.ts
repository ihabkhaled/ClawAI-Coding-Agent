import type { TerminalCapture } from '../core/terminal-reference.types';
import type * as vscode from 'vscode';

export interface EditorReadersPorts {
  readonly enabled: () => boolean;
  /** The path inside the selected folder, or undefined when it is not there. */
  readonly relativePath: (uri: vscode.Uri) => string | undefined;
  /** The exclusion rules in force now. Throws when they cannot be read. */
  readonly excludedPatterns: (signal?: AbortSignal) => Promise<readonly string[]>;
  /** Throws when the file's real place is outside the folder, for example through a link. */
  readonly assertContained: (path: string) => Promise<unknown>;
  readonly capture: (terminal: vscode.Terminal) => TerminalCapture | undefined;
}
