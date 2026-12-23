import path from 'node:path';

import * as vscode from 'vscode';

import { readDebugState } from '../core/debug-state';
import { cleanEditorLabel, cleanEditorText } from '../core/editor-readers';
import { shownPathTest } from '../core/editor-readers-exclusion';
import {
  DEBUG_READ_TIMEOUT_MS,
  EDITOR_COMMAND_CHARACTERS,
  EDITOR_LABEL_CHARACTERS,
  EDITOR_MAX_TABS,
  EDITOR_MAX_TERMINALS,
  EDITOR_PROBLEM_CHARACTERS,
  EDITOR_SELECTION_CHARACTERS,
  EDITOR_TERMINAL_CHARACTERS,
} from '../core/editor-readers.constants';
import { selectDiagnostics } from '../core/workspace-diagnostics';
import { VscodeWorkspaceDiagnostics } from '../infrastructure/vscode-workspace-diagnostics';

import type { DebugSourcePlace, DebugState } from '../core/debug-state.types';
import type {
  EditorReaders,
  OpenEditor,
  OpenEditorsView,
  ProblemsQuery,
  SelectionView,
  TerminalCommandView,
} from '../core/editor-readers.types';
import type { DiagnosticsSelection } from '../core/workspace-diagnostics';
import type { EditorReadersPorts } from './editor-readers-service.types';

type ShownPath = (uri: vscode.Uri) => string | undefined;

/** The file a tab shows; for a comparison, its editable side. */
function tabUri(tab: vscode.Tab): vscode.Uri | undefined {
  const { input } = tab;
  if (input instanceof vscode.TabInputTextDiff) return input.modified;
  if (
    input instanceof vscode.TabInputText ||
    input instanceof vscode.TabInputNotebook ||
    input instanceof vscode.TabInputCustom
  ) {
    return input.uri;
  }
  return undefined;
}

/** A debug adapter names a source by a path or by an address; anything else is not a file. */
function sourceUri(source: string): vscode.Uri | undefined {
  if (path.isAbsolute(source)) return vscode.Uri.file(source);
  return /^[a-z][a-z\d+.-]+:\/\//iu.test(source) ? vscode.Uri.parse(source) : undefined;
}

function pausedFrame(): vscode.DebugStackFrame | undefined {
  // VS Code focuses a stack frame only while its thread is stopped.
  const item = vscode.debug.activeStackItem;
  return item instanceof vscode.DebugStackFrame ? item : undefined;
}

/** Reads the editor for the `workspace.editor` tool and for the attach commands. */
export class EditorReadersService implements EditorReaders {
  constructor(private readonly ports: EditorReadersPorts) {}

  enabled(): boolean {
    return this.ports.enabled();
  }

  async openEditors(signal?: AbortSignal): Promise<OpenEditorsView> {
    const shown = await this.shownPaths(signal);
    const tabs = vscode.window.tabGroups.all.flatMap((group) =>
      group.tabs.map((tab) => ({ tab, active: tab.isActive && group.isActive })),
    );
    const editors = new Map<string, OpenEditor>();
    let notShown = 0;
    for (const { active, tab } of tabs) {
      const uri = tabUri(tab);
      const file = uri === undefined ? undefined : shown(uri);
      const known = file === undefined ? undefined : editors.get(file);
      if (file === undefined || (known === undefined && editors.size >= EDITOR_MAX_TABS)) {
        notShown += 1;
        continue;
      }
      editors.set(file, {
        path: file,
        active: active || known?.active === true,
        dirty: tab.isDirty || known?.dirty === true,
      });
    }
    return { editors: [...editors.values()], notShown };
  }

  async selection(signal?: AbortSignal): Promise<SelectionView | undefined> {
    const { activeTextEditor, visibleTextEditors } = vscode.window;
    // A chat opened as an editor tab takes the focus; the file beside it is still what is meant.
    const editor =
      activeTextEditor ??
      visibleTextEditors.find(({ selection }) => !selection.isEmpty) ??
      visibleTextEditors[0];
    if (editor === undefined) return undefined;
    const { document, selection } = editor;
    const file = (await this.shownPaths(signal))(document.uri);
    if (file === undefined) return undefined;
    await this.ports.assertContained(file);
    return {
      path: file,
      startLine: selection.start.line + 1,
      endLine: selection.end.line + 1,
      dirty: document.isDirty,
      ...cleanEditorText(document.getText(selection), EDITOR_SELECTION_CHARACTERS),
    };
  }

  async problems(query: ProblemsQuery, signal?: AbortSignal): Promise<DiagnosticsSelection> {
    const all = new VscodeWorkspaceDiagnostics(await this.shownPaths(signal)).current();
    const selected = selectDiagnostics(all, query);
    return {
      ...selected,
      diagnostics: selected.diagnostics.map((problem) => ({
        ...problem,
        message: cleanEditorText(problem.message, EDITOR_PROBLEM_CHARACTERS).text,
      })),
    };
  }

  terminalCommands(name?: string): readonly TerminalCommandView[] {
    const { activeTerminal, terminals } = vscode.window;
    return [...terminals]
      .filter((terminal) => name === undefined || terminal.name === name)
      .sort((left, right) => Number(right === activeTerminal) - Number(left === activeTerminal))
      .flatMap((terminal) => {
        const capture = this.ports.capture(terminal);
        if (capture === undefined) return [];
        const output = cleanEditorText(capture.output, EDITOR_TERMINAL_CHARACTERS, 'end');
        const { command } = capture;
        return [
          {
            terminal: cleanEditorLabel(capture.terminalName, EDITOR_LABEL_CHARACTERS),
            active: terminal === activeTerminal,
            output: output.text,
            truncated: output.truncated,
            ...(command === undefined
              ? {}
              : { command: cleanEditorText(command, EDITOR_COMMAND_CHARACTERS).text }),
          },
        ];
      })
      .slice(0, EDITOR_MAX_TERMINALS);
  }

  async debugState(depth: number, signal?: AbortSignal): Promise<DebugState | undefined> {
    if (pausedFrame() === undefined) return undefined;
    const shown = await this.shownPaths(signal);
    const frame = pausedFrame();
    if (frame === undefined) return undefined;
    const { frameId, session, threadId } = frame;
    return readDebugState(
      {
        sessionName: session.name,
        sessionType: session.type,
        threadId,
        frameId,
        request: (command, args) => session.customRequest(command, args),
        place: (source) => this.place(source, shown),
        stillPaused: () => {
          const now = pausedFrame();
          return (
            now?.session.id === session.id && now.threadId === threadId && now.frameId === frameId
          );
        },
      },
      { depth, timeoutMs: DEBUG_READ_TIMEOUT_MS },
      signal,
    );
  }

  private place(source: string | undefined, shown: ShownPath): DebugSourcePlace {
    const uri = source === undefined ? undefined : sourceUri(source);
    if (uri === undefined || this.ports.relativePath(uri) === undefined) return { kind: 'outside' };
    const file = shown(uri);
    return file === undefined ? { kind: 'excluded' } : { kind: 'workspace', path: file };
  }

  private async shownPaths(signal: AbortSignal | undefined): Promise<ShownPath> {
    // The policy refuses the tool in an untrusted workspace; this holds for the commands too.
    if (!vscode.workspace.isTrusted) {
      throw new Error('Reading the editor needs a trusted workspace.');
    }
    const mayShow = shownPathTest(await this.ports.excludedPatterns(signal));
    signal?.throwIfAborted();
    return (uri) => {
      const file = this.ports.relativePath(uri);
      return file !== undefined && mayShow(file) ? file : undefined;
    };
  }
}
