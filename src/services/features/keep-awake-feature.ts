import * as vscode from 'vscode';
import { z } from 'zod';

import { startKeepAwake } from '../../infrastructure/keep-awake-helper';
import { userSetting } from '../feature-settings';
import { KeepAwakeService } from '../keep-awake-service';

import type { RegisterFeature } from '../feature-host.types';

const SETTING = 'keepAwake.enabled';

function switchedOn(): boolean {
  return userSetting(SETTING, z.boolean(), false);
}

/** The helper would run where the extension runs, which here is not the user's computer. */
function isElsewhere(): boolean {
  return vscode.env.remoteName !== undefined || vscode.env.uiKind === vscode.UIKind.Web;
}

/** "Keep the computer awake during a run": off by default, the user's own setting only. */
export const registerKeepAwake: RegisterFeature = (host) => {
  const service = new KeepAwakeService({
    enabled: () => vscode.workspace.isTrusted && !isElsewhere() && switchedOn(),
    start: startKeepAwake,
    log: (message) => {
      host.logger.info(message);
    },
  });
  const unsubscribe = host.state.subscribe((snapshot) => {
    service.update(snapshot);
  });
  return [
    { dispose: unsubscribe },
    service,
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (!event.affectsConfiguration(`clawAI.${SETTING}`)) return;
      service.retry();
      service.update(host.state.snapshot);
      if (!switchedOn() || !isElsewhere()) return;
      void vscode.window.showInformationMessage(
        vscode.l10n.t('ClawAI cannot keep your computer awake from a remote or browser window.'),
      );
    }),
  ];
};
