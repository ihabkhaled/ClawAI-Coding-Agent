import * as vscode from 'vscode';

import { EDITOR_TOOL_SETTING } from '../core/editor-readers.constants';

/** The USER value only: a cloned repository must not be able to open the terminal to the agent. */
export function editorToolSwitchedOn(): boolean {
  const inspected = vscode.workspace.getConfiguration('clawAI').inspect(EDITOR_TOOL_SETTING);
  return inspected?.globalValue === true;
}
