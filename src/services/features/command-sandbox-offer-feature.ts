import * as vscode from 'vscode';

import { probeCommandSandboxHost } from '../../infrastructure/command-sandbox-host-probe';
import { commandSandboxWorks } from '../../infrastructure/command-sandbox-trial';
import { offerCommandSandbox, rememberSandboxOffer } from '../command-sandbox-offer';
import { COMMAND_SANDBOX_OFFER_DELAY_MS } from '../command-sandbox-offer.constants';

import type { RegisterFeature } from '../feature-host.types';

const MODE_KEY = 'commandSandbox.mode';

async function ask(): Promise<boolean> {
  const turnOn = vscode.l10n.t('Turn on');
  const choice = await vscode.window.showInformationMessage(
    vscode.l10n.t(
      "ClawAI can run the agent's commands in a sandbox. They could then change files only in your project and temporary folders, and would have no network, so installing packages fails until you allow it. You can change this at any time in the setting {0}. Turn the sandbox on?",
      'clawAI.commandSandbox.mode',
    ),
    turnOn,
    vscode.l10n.t('Not now'),
  );
  return choice === turnOn;
}

/** The one-time offer to turn the command sandbox on, for new installations only. */
export const registerCommandSandboxOffer: RegisterFeature = (host) => {
  const memory = host.context.globalState;
  const settings = (): vscode.WorkspaceConfiguration => vscode.workspace.getConfiguration('clawAI');
  const failed = (error: unknown): void => {
    host.logger.error(`The command sandbox offer failed: ${String(error)}`);
  };
  void rememberSandboxOffer(memory).catch(failed);
  const timer = setTimeout(() => {
    void offerCommandSandbox({
      memory,
      platform: process.platform,
      trusted: () => vscode.workspace.isTrusted,
      modeChosen: () => settings().inspect(MODE_KEY)?.globalValue !== undefined,
      works: () => commandSandboxWorks(probeCommandSandboxHost()),
      ask,
      turnOn: () => settings().update(MODE_KEY, 'auto', vscode.ConfigurationTarget.Global),
    }).catch(failed);
  }, COMMAND_SANDBOX_OFFER_DELAY_MS);
  return [
    new vscode.Disposable(() => {
      clearTimeout(timer);
    }),
  ];
};
