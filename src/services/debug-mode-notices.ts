import * as vscode from 'vscode';

import type { DebugAction, DebugModeNotice, DebugModeView, ProbeFile } from './debug-mode.types';

function actionLabel(action: DebugAction): string {
  switch (action) {
    case 'keep':
      return vscode.l10n.t('Keep the lines and finish');
    case 'recheck':
      return vscode.l10n.t('Check again');
    case 'remove':
      return vscode.l10n.t('Remove temporary lines');
    case 'reproduced':
      return vscode.l10n.t('I reproduced it');
    case 'show':
      return vscode.l10n.t('Show temporary lines');
    case 'stop':
      return vscode.l10n.t('Stop debugging');
  }
}

/** The actions that make sense now, the most useful first. */
export function debugActions(view: DebugModeView): readonly DebugAction[] {
  if (view.phase === 'running') return ['stop'];
  if (view.phase === 'cleaning') return [];
  return [
    ...(view.canContinue && view.lineCount > 0 ? (['reproduced'] as const) : []),
    ...(view.removableCount > 0 ? (['remove'] as const) : []),
    ...(view.lineCount > 0 ? (['show'] as const) : []),
    'recheck',
    'keep',
  ];
}

export function debugStatusText(view: DebugModeView): string {
  if (view.phase === 'waiting') return vscode.l10n.t('Debug mode: waiting for you');
  if (view.phase === 'leftovers') {
    return vscode.l10n.t('Debug mode: temporary lines left: {0}', String(view.lineCount));
  }
  return vscode.l10n.t('Debug mode: working');
}

function leftoverText({ lineCount, removableCount }: DebugModeView): string {
  const left = vscode.l10n.t('Temporary debug lines still in your files: {0}.', String(lineCount));
  const byHand = lineCount - removableCount;
  if (byHand === 0) return left;
  const hint = vscode.l10n.t('Lines that need you: {0}. Show them to see why.', String(byHand));
  return `${left} ${hint}`;
}

async function ask(
  text: string,
  actions: readonly DebugAction[],
  warn: boolean,
): Promise<DebugAction | undefined> {
  const labels = actions.map(actionLabel);
  const picked = warn
    ? await vscode.window.showWarningMessage(text, ...labels)
    : await vscode.window.showInformationMessage(text, ...labels);
  return actions.find((action) => actionLabel(action) === picked);
}

/** Tells the user where the session stands; resolves with the button they chose. */
export async function announceDebugNotice(
  notice: DebugModeNotice,
): Promise<DebugAction | undefined> {
  if (notice.kind === 'clean') {
    const text = notice.early
      ? vscode.l10n.t('The debugging run stopped early. No temporary lines are left.')
      : vscode.l10n.t('Debug mode finished. No temporary lines are left.');
    return ask(text, [], false);
  }
  const { view } = notice;
  if (notice.kind === 'waiting') {
    const text = vscode.l10n.t(
      'Temporary log lines added: {0}. Reproduce the bug now, then choose "I reproduced it".',
      String(view.lineCount),
    );
    return ask(text, ['reproduced', 'show'], false);
  }
  if (notice.kind === 'unchecked') {
    const text = vscode.l10n.t(
      'Debug mode could not check every file for temporary lines. Search for {0} to be sure.',
      view.tag,
    );
    return ask(text, ['recheck', 'keep'], true);
  }
  const actions = debugActions(view).filter((action) => action === 'remove' || action === 'show');
  return ask(leftoverText(view), actions, true);
}

/** The status bar's menu. */
export async function pickDebugAction(view: DebugModeView): Promise<DebugAction | undefined> {
  const picked = await vscode.window.showQuickPick(
    debugActions(view).map((action) => ({ label: actionLabel(action), action })),
    { title: debugStatusText(view) },
  );
  return picked?.action;
}

/** Why the clean-up leaves a line to the user. */
function lineDetail({ unsaved }: ProbeFile, removable: boolean): { detail?: string } {
  if (unsaved === true) {
    return { detail: vscode.l10n.t('Already removed here. Save the file to finish.') };
  }
  if (removable) return {};
  return {
    detail: vscode.l10n.t('Remove this line yourself: deleting it could change other code.'),
  };
}

/** Lists the lines and opens the one that is picked. */
export async function showProbeLines(files: readonly ProbeFile[]): Promise<void> {
  const picked = await vscode.window.showQuickPick(
    files.flatMap((file) =>
      file.lines.map((line) => ({
        label: `${file.label}:${String(line.line)}`,
        description: line.text.slice(0, 200),
        ...lineDetail(file, line.removable),
        uri: file.uri,
        line: line.line,
      })),
    ),
    { title: vscode.l10n.t('Show temporary lines') },
  );
  if (picked === undefined) return;
  const start = new vscode.Position(picked.line - 1, 0);
  await vscode.window.showTextDocument(vscode.Uri.parse(picked.uri), {
    selection: new vscode.Range(start, start),
  });
}
