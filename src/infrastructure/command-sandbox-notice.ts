import * as vscode from 'vscode';

import type { CommandSandboxBlockKind } from '../core/command-sandbox.types';

let warned = false;
const asked = new Set<CommandSandboxBlockKind>();

const MODE_SETTING = 'clawAI.commandSandbox.mode';

/**
 * Says, once per window, that the sandbox the user chose is not there.
 *
 * Every command result says so too, but the model reads those. The person who
 * chose `auto` has to be told by the editor. A person who never touched the
 * setting is not warned: for them a missing sandbox is how the computer is, and
 * every result still says the command was not sandboxed.
 */
export function warnUnsandboxed(): void {
  if (warned) return;
  warned = true;
  void vscode.window.showWarningMessage(
    vscode.l10n.t(
      'No command sandbox works on this computer, so the agent runs its commands with your own permissions. To refuse commands instead, choose a specific sandbox in the setting {0}.',
      MODE_SETTING,
    ),
  );
}

async function updateSetting(key: string, value: unknown): Promise<void> {
  await vscode.workspace
    .getConfiguration('clawAI')
    .update(key, value, vscode.ConfigurationTarget.Global);
}

/**
 * Asks the person what to do after the sandbox stopped a command, once per kind
 * and window. The command already failed inside the sandbox and is never rerun
 * outside it: a yes only changes the setting for the commands that come next.
 */
export async function askAfterSandboxBlock(kind: CommandSandboxBlockKind): Promise<void> {
  if (asked.has(kind)) return;
  asked.add(kind);
  if (kind === 'network') {
    const allow = vscode.l10n.t('Allow network');
    const choice = await vscode.window.showWarningMessage(
      vscode.l10n.t(
        'A command failed because the sandbox keeps the network off. Nothing was run outside the sandbox. Allow network access for sandboxed commands? With no site list it is fully open; limit it in {0}.',
        'clawAI.commandSandbox.allowedHosts',
      ),
      allow,
      vscode.l10n.t('Keep it off'),
    );
    if (choice === allow) await updateSetting('commandSandbox.allowNetwork', true);
    return;
  }
  const turnOff = vscode.l10n.t('Turn the sandbox off');
  const reason =
    kind === 'write'
      ? vscode.l10n.t(
          'A command failed because the sandbox only lets commands change files in your project and temporary folders. Nothing was run outside the sandbox. You can turn the sandbox off in the setting {0}.',
          MODE_SETTING,
        )
      : vscode.l10n.t(
          'The command sandbox could not start on this computer, so a command failed. Nothing was run outside the sandbox. You can turn the sandbox off in the setting {0}.',
          MODE_SETTING,
        );
  const choice = await vscode.window.showWarningMessage(
    reason,
    turnOff,
    vscode.l10n.t('Keep it on'),
  );
  if (choice === turnOff) await updateSetting('commandSandbox.mode', 'off');
}
