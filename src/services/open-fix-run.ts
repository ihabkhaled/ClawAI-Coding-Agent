import * as vscode from 'vscode';

import { fixRunPrompt } from '../core/fix-with-clawai';
import { isSafeRelativeWorkspacePath } from '../core/workspace-path-policy';

import type { FixRunRange, FixRunRequest } from '../core/fix-with-clawai.types';
import type { FixRunHost } from './open-fix-run.types';

function editorRange(range: FixRunRange): vscode.Range {
  return new vscode.Range(
    Math.max(0, range.startLine - 1),
    Math.max(0, range.startColumn - 1),
    Math.max(0, range.endLine - 1),
    Math.max(0, range.endColumn - 1),
  );
}

async function showTarget(uri: vscode.Uri, range: FixRunRange): Promise<void> {
  try {
    await vscode.window.showTextDocument(uri, {
      preserveFocus: true,
      selection: editorRange(range),
    });
  } catch (error: unknown) {
    throw new Error(vscode.l10n.t('That file cannot be opened in a fix run.'), { cause: error });
  }
}

/**
 * Starts an ordinary agent run on one problem: shows the file at the problem,
 * opens the chat and sends the prompt.
 *
 * Build the request with `buildFixRunRequest`: it checks the path and quotes
 * the untrusted text, which this function does not do again. The run has the
 * user's own permission mode and nothing more, so every edit and command asks
 * exactly as it would if the user had typed the prompt.
 *
 * No context is attached (`none`) on purpose. The other modes scan the prompt
 * for `path:line` and `@file` references and attach those files, and here that
 * would let the text of a diagnostic choose which files are sent.
 */
export async function openFixRun(host: FixRunHost, request: FixRunRequest): Promise<void> {
  if (!vscode.workspace.isTrusted) {
    throw new Error(vscode.l10n.t('Fix with ClawAI needs a trusted workspace.'));
  }
  if (!isSafeRelativeWorkspacePath(request.path)) {
    throw new Error(vscode.l10n.t('That file cannot be opened in a fix run.'));
  }
  const folder = host.workspaceScope.selectedFolder();
  await showTarget(vscode.Uri.joinPath(folder.uri, request.path), request.range);
  const sessionId = await host.coordinator.openChat();
  await host.coordinator.runAgent({
    content: fixRunPrompt(request),
    contextMode: 'none',
    ...(sessionId === undefined ? {} : { sessionId }),
  });
}
