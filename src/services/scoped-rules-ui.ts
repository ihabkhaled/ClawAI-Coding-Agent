import * as vscode from 'vscode';

import type {
  ScopedRuleEntry,
  ScopedRuleProblem,
  ScopedRuleSelection,
} from '../sdk/scoped-rules.types';

interface RuleItem extends vscode.QuickPickItem {
  /** Absent on a heading. */
  readonly entry?: ScopedRuleEntry;
}

export interface ScopedRulesView {
  readonly folder: vscode.Uri;
  /** The file the list is about; absent when none is open. */
  readonly file: string | undefined;
  readonly selection: ScopedRuleSelection;
  readonly setDisabled: (path: string, disabled: boolean) => Thenable<void>;
}

function problemText(problem: ScopedRuleProblem | undefined): string {
  switch (problem) {
    case 'too-large':
      return vscode.l10n.t('Not used: the file is too large.');
    case 'link':
      return vscode.l10n.t('Not used: it is a link that is not allowed.');
    case 'too-many':
      return vscode.l10n.t('Not used: this folder has too many rule files.');
    case 'empty':
      return vscode.l10n.t('Not used: the file is empty.');
    case 'broken-header':
      return vscode.l10n.t('Not used: the header at the top of the file cannot be read.');
    case 'unreadable':
    case undefined:
      return vscode.l10n.t('Not used: the file cannot be read.');
  }
}

function usedText({ match }: ScopedRuleEntry): string {
  if (match?.file === undefined) return vscode.l10n.t('Used for every file.');
  return match.pattern === undefined
    ? vscode.l10n.t('Used: {0} is in the same folder or below it.', match.file)
    : vscode.l10n.t('Used: {0} matches {1}.', match.file, match.pattern);
}

function why(entry: ScopedRuleEntry): string {
  switch (entry.status) {
    case 'used':
      return usedText(entry);
    case 'duplicate':
      return vscode.l10n.t('Not used: another rule file has the same text.');
    case 'over-limit':
      return vscode.l10n.t('Not used: the rules together are too long.');
    case 'no-match':
      return vscode.l10n.t('Not used: it is for other files.');
    case 'manual':
      return vscode.l10n.t('Not used: it does not say which files it is for.');
    case 'off':
      return vscode.l10n.t('Not used: the file itself switches the rule off.');
    case 'disabled':
      return vscode.l10n.t('Not used: you turned it off.');
    case 'problem':
      return problemText(entry.problem);
  }
}

function heading(label: string): RuleItem {
  return { label, kind: vscode.QuickPickItemKind.Separator };
}

function ruleItems(entries: readonly ScopedRuleEntry[]): RuleItem[] {
  return entries.map((entry) => ({ label: entry.path, detail: why(entry), entry }));
}

async function openRule(folder: vscode.Uri, path: string): Promise<void> {
  try {
    await vscode.window.showTextDocument(vscode.Uri.joinPath(folder, ...path.split('/')));
  } catch {
    await vscode.window.showWarningMessage(vscode.l10n.t('The rule file could not be opened.'));
  }
}

async function actOnRule(view: ScopedRulesView, entry: ScopedRuleEntry): Promise<void> {
  // Opening a refused link would go exactly where it was not allowed to lead.
  const open = entry.problem === 'link' ? [] : [vscode.l10n.t('Open the rule file')];
  const turnOff = vscode.l10n.t('Turn this rule off');
  const turnOn = vscode.l10n.t('Turn this rule on');
  const toggle = entry.status === 'disabled' ? turnOn : turnOff;
  const actions = entry.status === 'problem' ? open : [...open, toggle];
  if (actions.length === 0) return;
  const action = await vscode.window.showQuickPick(actions, {
    title: entry.path,
    placeHolder: why(entry),
  });
  if (action === undefined) return;
  if (action === toggle) await view.setDisabled(entry.path, toggle === turnOff);
  else await openRule(view.folder, entry.path);
}

/** Lists every rule file with the reason it is or is not used for the current file. */
export async function showScopedRules(view: ScopedRulesView): Promise<void> {
  const { entries } = view.selection;
  if (entries.length === 0) {
    await vscode.window.showInformationMessage(
      vscode.l10n.t('No rule files were found. Add one in .clawai/rules to guide ClawAI.'),
    );
    return;
  }
  const used = entries.filter((entry) => entry.status === 'used');
  const unused = entries.filter((entry) => entry.status !== 'used');
  const items = [
    ...(used.length === 0 ? [] : [heading(vscode.l10n.t('In use')), ...ruleItems(used)]),
    ...(unused.length === 0 ? [] : [heading(vscode.l10n.t('Not in use')), ...ruleItems(unused)]),
  ];
  const picked = await vscode.window.showQuickPick(items, {
    title:
      view.file === undefined
        ? vscode.l10n.t('Rules used when no file is open')
        : vscode.l10n.t('Rules for {0}', view.file),
    placeHolder: vscode.l10n.t('Later rules win. Pick a rule to open it or turn it off.'),
    matchOnDetail: true,
  });
  if (picked?.entry !== undefined) await actOnRule(view, picked.entry);
}
