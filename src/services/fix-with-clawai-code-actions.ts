import * as vscode from 'vscode';

import type { FixWithClawAiDiagnosticInput } from '../core/fix-with-clawai.types';

/** What the provider needs from the extension, read fresh on every call. */
export interface FixWithClawAiCodeActionsDependencies {
  readonly workspaceTrusted: () => boolean;
  /** Workspace-relative, forward-slashed; the same shape `WorkspaceDiagnostic.path` uses. */
  readonly relativePath: (uri: vscode.Uri) => string;
}

function codeOf(code: vscode.Diagnostic['code']): string | undefined {
  if (code === undefined) return undefined;
  if (typeof code === 'string') return code;
  if (typeof code === 'number') return String(code);
  return String(code.value);
}

function inputFor(
  document: vscode.TextDocument,
  diagnostic: vscode.Diagnostic,
  relativePath: (uri: vscode.Uri) => string,
): FixWithClawAiDiagnosticInput {
  const code = codeOf(diagnostic.code);
  return {
    kind: 'diagnostic',
    path: relativePath(document.uri),
    line: diagnostic.range.start.line + 1,
    column: diagnostic.range.start.character + 1,
    endLine: diagnostic.range.end.line + 1,
    endColumn: diagnostic.range.end.character + 1,
    ...(diagnostic.source === undefined ? {} : { source: diagnostic.source }),
    ...(code === undefined ? {} : { code }),
    message: diagnostic.message,
  };
}

/**
 * One quick fix per diagnostic that overlaps the requested range, each
 * carrying that diagnostic's own file, range and message so the run opens
 * already filled in rather than re-reading the current selection.
 *
 * Returns no actions in an untrusted workspace: the run this leads to needs
 * a write, and there is nothing useful a read-only quick fix could offer
 * here instead.
 */
export class FixWithClawAiCodeActionsProvider implements vscode.CodeActionProvider {
  static readonly providedCodeActionKinds = [vscode.CodeActionKind.QuickFix];

  constructor(private readonly deps: FixWithClawAiCodeActionsDependencies) {}

  provideCodeActions(
    document: vscode.TextDocument,
    range: vscode.Range | vscode.Selection,
    context: vscode.CodeActionContext,
  ): vscode.CodeAction[] {
    if (!this.deps.workspaceTrusted()) return [];

    return context.diagnostics
      .filter((diagnostic) => diagnostic.range.intersection(range) !== undefined)
      .map((diagnostic) => {
        const title = vscode.l10n.t('Fix with ClawAI');
        const action = new vscode.CodeAction(title, vscode.CodeActionKind.QuickFix);
        action.diagnostics = [diagnostic];
        action.command = {
          command: 'clawAI.fixDiagnostic',
          title,
          arguments: [inputFor(document, diagnostic, this.deps.relativePath)],
        };
        return action;
      });
  }
}
