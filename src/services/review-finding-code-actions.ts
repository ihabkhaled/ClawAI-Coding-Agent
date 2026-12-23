import * as vscode from 'vscode';

import { REVIEW_PROBLEM_SOURCE } from '../core/review-problems.constants';

function findingAction(
  title: string,
  command: string,
  diagnostic: vscode.Diagnostic,
): vscode.CodeAction {
  const action = new vscode.CodeAction(title, vscode.CodeActionKind.QuickFix);
  action.diagnostics = [diagnostic];
  action.command = { command, title, arguments: [diagnostic.code] };
  return action;
}

/** Send to a fix run, or dismiss, on every review finding under the cursor. */
export class ReviewFindingCodeActionsProvider implements vscode.CodeActionProvider {
  static readonly providedCodeActionKinds = [vscode.CodeActionKind.QuickFix];

  provideCodeActions(
    _document: vscode.TextDocument,
    _range: vscode.Range | vscode.Selection,
    context: vscode.CodeActionContext,
  ): vscode.CodeAction[] {
    return context.diagnostics
      .filter(
        (diagnostic) =>
          diagnostic.source === REVIEW_PROBLEM_SOURCE && typeof diagnostic.code === 'string',
      )
      .flatMap((diagnostic) => [
        findingAction(
          vscode.l10n.t('Send this finding to a fix run'),
          'clawAI.fixReviewFinding',
          diagnostic,
        ),
        findingAction(
          vscode.l10n.t('Dismiss this finding'),
          'clawAI.dismissReviewFinding',
          diagnostic,
        ),
      ]);
  }
}
