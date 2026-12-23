import * as vscode from 'vscode';

export interface TurnOnOffer {
  /** The setting under `clawAI.`, written to the USER settings only. */
  readonly setting: string;
  readonly message: string;
  /** What it costs and what leaves the computer, said before the person agrees. */
  readonly detail: string;
}

/**
 * A feature that is off until the user turns it on. The person has just pressed
 * its command, so one dialog says what it costs and sends, and "Turn On" writes
 * the user setting and goes on. Nothing in a repository can do this for them.
 */
export async function offerTurnOn(offer: TurnOnOffer): Promise<boolean> {
  const turnOn = vscode.l10n.t('Turn On');
  const choice = await vscode.window.showWarningMessage(
    offer.message,
    { modal: true, detail: offer.detail },
    turnOn,
  );
  if (choice !== turnOn) return false;
  await vscode.workspace
    .getConfiguration('clawAI')
    .update(offer.setting, true, vscode.ConfigurationTarget.Global);
  return true;
}
