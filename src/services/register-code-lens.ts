import * as vscode from 'vscode';

import { CODE_LENS_ENABLED_BY_DEFAULT } from './register-code-lens.constants';

import type { ClawAiCodeLensSettings } from './register-code-lens.types';

function buildLenses(document: vscode.TextDocument): vscode.CodeLens[] {
  if (document.lineCount === 0) return [];
  const range = document.lineAt(0).range;
  return [
    new vscode.CodeLens(range, {
      command: 'clawAI.askSelection',
      title: vscode.l10n.t('Explain with ClawAI'),
    }),
    new vscode.CodeLens(range, {
      command: 'clawAI.generateTests',
      title: vscode.l10n.t('Generate tests with ClawAI'),
    }),
    new vscode.CodeLens(range, {
      command: 'clawAI.generateDocs',
      title: vscode.l10n.t('Document with ClawAI'),
    }),
  ];
}

const DEFAULT_SETTINGS: Pick<ClawAiCodeLensSettings, 'isCodeLensEnabled'> = {
  isCodeLensEnabled: () => CODE_LENS_ENABLED_BY_DEFAULT,
};

/**
 * Registers the ClawAI CodeLens provider for "Explain", "Test" and
 * "Document". Off by default: `provideCodeLenses` only ever reads
 * `document.lineCount` and the first line's range, so a large file costs the
 * same single cheap check whether the setting is on or off.
 */
export function registerCodeLens(
  settings: Pick<ClawAiCodeLensSettings, 'isCodeLensEnabled'> = DEFAULT_SETTINGS,
): vscode.Disposable {
  return vscode.languages.registerCodeLensProvider('*', {
    provideCodeLenses(document: vscode.TextDocument): vscode.CodeLens[] {
      if (!settings.isCodeLensEnabled()) return [];
      return buildLenses(document);
    },
  });
}
