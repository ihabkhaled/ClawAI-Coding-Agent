import * as vscode from 'vscode';

import { platformWorkflowPrompt } from '../../core/platforms/workflows/platform-workflow-prompt';
import { withFailureNotice } from '../command-failure-notice';
import { askInputs, pickPlatforms, pickRecipe } from '../platform-workflow-picks';

import type { FeatureHost, RegisterFeature } from '../feature-host.types';

/** True when a run may start; otherwise the user is told why not. */
async function canStart(host: FeatureHost): Promise<boolean> {
  if (!vscode.workspace.isTrusted) {
    await vscode.window.showInformationMessage(
      vscode.l10n.t('Platform workflows need a trusted workspace.'),
    );
    return false;
  }
  if (!host.state.snapshot.connected) {
    await vscode.window.showInformationMessage(
      vscode.l10n.t('Connect to ClawAI before sending a request.'),
    );
    return false;
  }
  return true;
}

/**
 * Recipe, platforms, inputs, then one ordinary agent run in the chat.
 *
 * The run has the user's own permission mode and nothing more. No context is
 * attached (`none`) because the other modes scan the prompt for file
 * references, and a pasted ticket title must not choose which files are sent.
 */
async function startWorkflow(host: FeatureHost): Promise<void> {
  if (!(await canStart(host))) return;
  const recipe = await pickRecipe();
  if (recipe === undefined) return;
  const choices = await pickPlatforms(host, recipe);
  if (choices === undefined) return;
  const answers = await askInputs(recipe);
  if (answers === undefined) return;
  const sessionId = await host.coordinator.openChat();
  await host.coordinator.runAgent({
    content: platformWorkflowPrompt(recipe, choices, answers),
    contextMode: 'none',
    ...(sessionId === undefined ? {} : { sessionId }),
  });
}

/** Ready-made jobs across connected platforms. Only the command starts one, never a schedule. */
export const registerPlatformWorkflows: RegisterFeature = (host) => [
  vscode.commands.registerCommand('clawAI.startPlatformWorkflow', () =>
    withFailureNotice(() => startWorkflow(host)),
  ),
];
