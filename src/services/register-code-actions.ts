import * as vscode from 'vscode';

import type { ClawAiCodeActionDefinition } from './register-code-actions.types';

function buildDefinitions(): readonly ClawAiCodeActionDefinition[] {
  return [
    { command: 'clawAI.askSelection', title: vscode.l10n.t('Explain with ClawAI') },
    { command: 'clawAI.generateTests', title: vscode.l10n.t('Generate tests with ClawAI') },
    { command: 'clawAI.generateDocs', title: vscode.l10n.t('Document with ClawAI') },
  ];
}

/**
 * Offers "Explain", "Test" and "Document" as code actions. Each dispatches to
 * the existing ClawAI command of the same name; the dispatched command
 * decides for itself what context (selection or workspace) it needs, so this
 * provider stays eligible for any document and does no file I/O of its own.
 */
export function registerCodeActions(): vscode.Disposable {
  return vscode.languages.registerCodeActionsProvider('*', {
    provideCodeActions(
      _document: vscode.TextDocument,
      _range: vscode.Range | vscode.Selection,
      _context: vscode.CodeActionContext,
      token: vscode.CancellationToken,
    ): vscode.CodeAction[] {
      if (token.isCancellationRequested) return [];
      return buildDefinitions().map((definition) => {
        const action = new vscode.CodeAction(definition.title, vscode.CodeActionKind.Empty);
        action.command = { command: definition.command, title: definition.title };
        return action;
      });
    },
  });
}
