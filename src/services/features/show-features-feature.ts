import * as vscode from 'vscode';

import { featureGroups } from '../show-features-groups';

import type { RegisterFeature } from '../feature-host.types';
import type { FeatureEntry } from '../show-features-groups';

interface FeatureItem extends vscode.QuickPickItem {
  readonly entry?: FeatureEntry;
}

function items(): FeatureItem[] {
  return featureGroups().flatMap((group) => [
    { label: group.heading, kind: vscode.QuickPickItemKind.Separator },
    ...group.entries.map((entry) => ({ label: entry.label, entry })),
  ]);
}

/**
 * "What Can I Do Here?": one list of what ClawAI does, grouped by intent, so
 * nobody has to scroll more than a hundred palette entries. It only runs the
 * command that was picked; every approval and setting of that command applies.
 */
export const registerShowFeatures: RegisterFeature = () => [
  vscode.commands.registerCommand('clawAI.showFeatures', async () => {
    const picked = await vscode.window.showQuickPick(items(), {
      title: vscode.l10n.t('What Can I Do Here?'),
      placeHolder: vscode.l10n.t('Pick what you want to do'),
      matchOnDescription: true,
    });
    if (picked?.entry !== undefined) {
      await vscode.commands.executeCommand(picked.entry.command);
    }
  }),
];
