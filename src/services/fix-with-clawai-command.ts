import * as vscode from 'vscode';

import { buildFixRunRequest } from '../core/fix-with-clawai';

import type { FixWithClawAiInput, FixWithClawAiRefusal } from '../core/fix-with-clawai.types';
import type { FixWithClawAiDependencies } from './fix-with-clawai-command.types';

function refusalMessage(refusal: FixWithClawAiRefusal): string {
  if (refusal === 'unsafe-path') return vscode.l10n.t('That file cannot be opened in a fix run.');
  return vscode.l10n.t('There is nothing to fix: the message is empty.');
}

/**
 * Shared handler behind the diagnostic quick fix and the failed-test fix
 * action: both build the same `FixRunRequest` and hand it to `openRun`.
 *
 * Hidden in untrusted workspaces: a fix run needs the normal edit approvals,
 * and those already refuse writes there, but this stops before even asking,
 * because a write would be needed to do anything useful with the answer.
 */
export async function fixWithClawAi(
  deps: FixWithClawAiDependencies,
  input: FixWithClawAiInput,
): Promise<void> {
  if (!deps.workspaceTrusted()) {
    await vscode.window.showInformationMessage(
      vscode.l10n.t('Fix with ClawAI needs a trusted workspace.'),
    );
    return;
  }

  const built = buildFixRunRequest(input);
  if (!built.ok) {
    await vscode.window.showErrorMessage(refusalMessage(built.refusal));
    return;
  }

  await deps.openRun(built.request);
}
