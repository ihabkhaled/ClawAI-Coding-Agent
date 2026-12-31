import * as vscode from 'vscode';

/** A blank answer card would read as success, so a result with no words says so. */
export function withAnswerText(result: unknown): unknown {
  if (typeof result !== 'object' || result === null || !('content' in result)) return result;
  const { content } = result;
  if (typeof content !== 'string' || content.trim().length > 0 || 'editPlan' in result) {
    return result;
  }
  return { ...result, content: vscode.l10n.t('The model returned an empty answer.') };
}
