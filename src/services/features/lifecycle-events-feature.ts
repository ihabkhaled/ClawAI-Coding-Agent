import * as vscode from 'vscode';

import { readLifecycleHooks } from '../../core/lifecycle-hook';
import { modelChoiceOf, modelSwitchBetween } from '../../core/model-switch';
import { announceLifecycleEvent } from '../lifecycle-announce';

import type { ModelChoice } from '../../core/model-switch.types';
import type { RegisterFeature } from '../feature-host.types';

/** A hook that was left out is a guard that is not running, so the user hears about it. */
function warnAboutRejectedHooks(): void {
  const value = vscode.workspace.getConfiguration('clawAI').inspect('hooks')?.globalValue;
  const { rejected } = readLifecycleHooks(value);
  if (rejected === 0) return;
  void vscode.window.showWarningMessage(
    vscode.l10n.t(
      'ClawAI ignored {0} hooks in your settings because they are not valid. They are not running.',
      String(rejected),
    ),
  );
}

/**
 * Tells the user's hooks when the model picker changes.
 *
 * The other events are fired where they happen: approvals, sub-agents,
 * compaction, and the run itself (`../run-lifecycle-watch`).
 */
export const registerLifecycleEvents: RegisterFeature = (host) => {
  let previous: ModelChoice | undefined;
  const unsubscribe = host.state.subscribe((snapshot) => {
    const current = modelChoiceOf(snapshot);
    const switched = modelSwitchBetween(previous, current);
    previous = current;
    if (switched !== undefined) announceLifecycleEvent(host.studio.hooks, switched);
  });
  warnAboutRejectedHooks();
  return [
    { dispose: unsubscribe },
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('clawAI.hooks')) warnAboutRejectedHooks();
    }),
  ];
};
