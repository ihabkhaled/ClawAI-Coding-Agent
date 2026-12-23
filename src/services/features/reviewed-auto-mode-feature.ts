import * as vscode from 'vscode';

import { ReviewedAutoModeService } from '../reviewed-auto-mode-service';
import { REVIEWED_AUTO_MODE_COMMANDS } from '../reviewed-auto-mode.constants';

import type { RegisterFeature } from '../feature-host.types';

/**
 * Reviewed auto mode: a second model answers ordinary approvals. Off by default.
 *
 * It is attached to the policy at all times and refuses to act until the user
 * switched it on and confirmed the model, so there is one place that decides.
 */
export const registerReviewedAutoMode: RegisterFeature = (host) => {
  const service = new ReviewedAutoModeService(host);
  const detach = host.studio.policy.autoReview.attach(service.reviewer);
  // Only the account and its models matter here; the state also changes with every streamed word.
  let seen: readonly unknown[] = [];
  const stopWatching = host.state.subscribe(({ connected, models, user }) => {
    const next = [connected, models, user?.id];
    if (next.every((value, index) => value === seen[index])) return;
    seen = next;
    service.refresh();
  });
  return [
    service,
    new vscode.Disposable(detach),
    new vscode.Disposable(stopWatching),
    vscode.workspace.onDidChangeConfiguration((event) => {
      service.settingsChanged(event).catch((error: unknown) => {
        host.logger.error(`Reviewed auto mode could not be set up: ${String(error)}`);
      });
    }),
    vscode.commands.registerCommand(REVIEWED_AUTO_MODE_COMMANDS.turnOn, () => service.turnOn()),
    vscode.commands.registerCommand(REVIEWED_AUTO_MODE_COMMANDS.turnOff, () => service.turnOff()),
    vscode.commands.registerCommand(REVIEWED_AUTO_MODE_COMMANDS.show, () =>
      service.showDecisions(),
    ),
  ];
};
