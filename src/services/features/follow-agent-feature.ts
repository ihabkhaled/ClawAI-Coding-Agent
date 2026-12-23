import * as vscode from 'vscode';
import { z } from 'zod';

import { userSetting } from '../feature-settings';
import { FollowAgentService } from '../follow-agent-service';

import type { RegisterFeature } from '../feature-host.types';

const SETTING = 'followAgent.enabled';

function enabled(): boolean {
  return userSetting(SETTING, z.boolean(), false);
}

/** While paused the toggle follows again; otherwise it turns the user's setting on or off. */
async function toggle(service: FollowAgentService): Promise<void> {
  if (service.paused()) {
    service.resume();
    return;
  }
  const next = !enabled();
  await vscode.workspace
    .getConfiguration('clawAI')
    .update(SETTING, next, vscode.ConfigurationTarget.Global);
  service.resume();
  void vscode.window.showInformationMessage(
    next
      ? vscode.l10n.t(
          'Following is on. Files the agent reads or changes open in the editor until you click into one.',
        )
      : vscode.l10n.t('Following is off.'),
  );
}

/** "Follow the agent": the editor shows each file the agent reads or changes. */
export const registerFollowAgent: RegisterFeature = (host) => {
  const service = new FollowAgentService({
    state: host.state,
    enabled,
    rootUri: (rootKey) => host.studio.files.workspaceRootUri(rootKey),
    log: (message) => {
      host.logger.warn(message);
    },
  });
  return [
    service,
    vscode.commands.registerCommand('clawAI.followAgent.toggle', () => toggle(service)),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration(`clawAI.${SETTING}`)) service.refresh();
    }),
  ];
};
