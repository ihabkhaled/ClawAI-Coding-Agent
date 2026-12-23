import * as vscode from 'vscode';

import {
  debugStateBlock,
  openEditorsBlock,
  problemsBlock,
  selectionBlock,
} from '../core/editor-readers';
import { DEBUG_DEFAULT_DEPTH, EDITOR_DEFAULT_PROBLEMS } from '../core/editor-readers.constants';

import { withFailureNotice } from './command-failure-notice';

import type { AttachEditorChoice, AttachEditorPorts } from './attach-editor-commands.types';

async function insertOr(
  ports: AttachEditorPorts,
  block: string | undefined,
  nothing: string,
): Promise<void> {
  if (block === undefined) await vscode.window.showInformationMessage(nothing);
  else await ports.insert(block);
}

async function attachOpenEditors(ports: AttachEditorPorts): Promise<void> {
  const view = await ports.readers.openEditors();
  await insertOr(
    ports,
    view.editors.length === 0 ? undefined : openEditorsBlock(view),
    vscode.l10n.t('No open file of the selected folder can be attached.'),
  );
}

async function attachSelection(ports: AttachEditorPorts): Promise<void> {
  const view = await ports.readers.selection();
  await insertOr(
    ports,
    view === undefined || view.text === '' ? undefined : selectionBlock(view),
    vscode.l10n.t(
      'Select text in a file of the selected folder first. Excluded files and credential files are never attached.',
    ),
  );
}

async function attachProblems(ports: AttachEditorPorts): Promise<void> {
  const view = await ports.readers.problems({
    minimumSeverity: 'warning',
    maxResults: EDITOR_DEFAULT_PROBLEMS,
  });
  await insertOr(
    ports,
    view.total === 0 ? undefined : problemsBlock(view),
    vscode.l10n.t('There are no errors or warnings to attach in the selected folder.'),
  );
}

async function attachDebugState(ports: AttachEditorPorts): Promise<void> {
  const state = await ports.readers.debugState(DEBUG_DEFAULT_DEPTH);
  await insertOr(
    ports,
    state === undefined ? undefined : debugStateBlock(state),
    vscode.l10n.t(
      'The debugger is not paused. Stop at a breakpoint, select a stack frame, then try again.',
    ),
  );
  if (state === undefined) return;
  await vscode.window.showInformationMessage(
    vscode.l10n.t(
      'Variables can hold secrets that ClawAI does not recognize. Check the text in the message box before you send it.',
    ),
  );
}

async function attachPicked(ports: AttachEditorPorts): Promise<void> {
  const choices: readonly AttachEditorChoice[] = [
    { label: vscode.l10n.t('Selected text'), attach: () => attachSelection(ports) },
    { label: vscode.l10n.t('Open files'), attach: () => attachOpenEditors(ports) },
    { label: vscode.l10n.t('Problems'), attach: () => attachProblems(ports) },
    {
      label: vscode.l10n.t('Last terminal command'),
      attach: async () => {
        await vscode.commands.executeCommand('clawAI.attachTerminalOutput');
      },
    },
    { label: vscode.l10n.t('Paused debugger'), attach: () => attachDebugState(ports) },
  ];
  const picked = await vscode.window.showQuickPick(choices, {
    title: vscode.l10n.t('Attach from the editor'),
  });
  await picked?.attach();
}

/** Nothing is read before the user picked it, and never in an untrusted workspace. */
async function whenTrusted(run: () => Promise<void>): Promise<void> {
  await withFailureNotice(async () => {
    if (vscode.workspace.isTrusted) {
      await run();
      return;
    }
    await vscode.window.showInformationMessage(
      vscode.l10n.t('Attaching from the editor needs a trusted workspace.'),
    );
  });
}

/** The commands behind the message box's "Attach from the editor" button and the debug menu. */
export function registerAttachEditorCommands(ports: AttachEditorPorts): vscode.Disposable[] {
  return [
    vscode.commands.registerCommand('clawAI.attachFromEditor', () =>
      whenTrusted(() => attachPicked(ports)),
    ),
    vscode.commands.registerCommand('clawAI.attachDebugState', () =>
      whenTrusted(() => attachDebugState(ports)),
    ),
  ];
}
