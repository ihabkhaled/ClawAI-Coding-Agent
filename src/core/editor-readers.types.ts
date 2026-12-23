import type { DebugState } from './debug-state.types';
import type { DiagnosticSeverity, DiagnosticsSelection } from './workspace-diagnostics';

export interface CleanText {
  readonly text: string;
  readonly truncated: boolean;
}

export interface OpenEditor {
  readonly path: string;
  readonly active: boolean;
  readonly dirty: boolean;
}

export interface OpenEditorsView {
  readonly editors: readonly OpenEditor[];
  /** Tabs left out: excluded, credential-named, outside the folder, not a file, or past the limit. */
  readonly notShown: number;
}

export interface SelectionView extends CleanText {
  readonly path: string;
  readonly startLine: number;
  readonly endLine: number;
  readonly dirty: boolean;
}

export interface TerminalCommandView {
  readonly terminal: string;
  readonly active: boolean;
  readonly output: string;
  readonly truncated: boolean;
  readonly command?: string;
}

export interface ProblemsQuery {
  readonly path?: string;
  readonly minimumSeverity: DiagnosticSeverity;
  readonly maxResults: number;
}

/**
 * What ClawAI may look at in the editor. Reading only: nothing here can type in
 * a terminal, evaluate an expression or move a debugged program.
 */
export interface EditorReaders {
  /** The user's own setting, read on every call. */
  enabled(): boolean;
  openEditors(signal?: AbortSignal): Promise<OpenEditorsView>;
  /** Undefined when no file that may be shown has a cursor in it. */
  selection(signal?: AbortSignal): Promise<SelectionView | undefined>;
  problems(query: ProblemsQuery, signal?: AbortSignal): Promise<DiagnosticsSelection>;
  /** The last finished command of each terminal, the active terminal first. */
  terminalCommands(name?: string): readonly TerminalCommandView[];
  /** Undefined when no debugged program is paused at a stack frame. */
  debugState(depth: number, signal?: AbortSignal): Promise<DebugState | undefined>;
}
