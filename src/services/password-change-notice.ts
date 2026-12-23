import * as vscode from 'vscode';

import { passwordChangeMessage } from '../backend/backend-error-message';
import { FRONTEND_CLOUD_URL } from '../core/configuration';
import { isPasswordChangeRequired, passwordChangePageUrl } from '../core/password-change';

import { ConfigurationService } from './configuration-service';
import { RESUME_AFTER_PASSWORD_CHANGE_COMMAND } from './password-change-notice.constants';

/** The connection settings are machine scoped, so a repository cannot redirect this page. */
function configuredPage(): string | undefined {
  try {
    return passwordChangePageUrl(
      new ConfigurationService().read().frontendUrl ?? FRONTEND_CLOUD_URL,
    );
  } catch {
    return undefined;
  }
}

/** Opens the page in the browser and says whether it opened; a failure is shown to the person. */
export async function openPasswordChangePage(
  page: () => string | undefined = configuredPage,
): Promise<boolean> {
  const address = page();
  if (address === undefined) {
    await vscode.window.showErrorMessage(
      vscode.l10n.t('The ClawAI web app address is not valid. Correct it in the settings.'),
    );
    return false;
  }
  if (await vscode.env.openExternal(vscode.Uri.parse(address, true))) return true;
  await vscode.window.showErrorMessage(
    vscode.l10n.t('The browser did not open. Change your password at {0}', address),
  );
  return false;
}

/** Not awaited by the notice: the command reports its own outcome and may show a new notice. */
function resume(): void {
  void vscode.commands.executeCommand(RESUME_AFTER_PASSWORD_CHANGE_COMMAND);
}

/** Opens the page, then waits for the person to say the change is done. */
export async function changePasswordInBrowser(): Promise<void> {
  if (!(await openPasswordChangePage())) return;
  const again = vscode.l10n.t('Try again');
  const choice = await vscode.window.showInformationMessage(
    vscode.l10n.t('Change your password in the browser, then select Try again here.'),
    again,
  );
  if (choice === again) resume();
}

async function ask(): Promise<void> {
  const change = vscode.l10n.t('Change password');
  const again = vscode.l10n.t('Try again');
  const choice = await vscode.window.showWarningMessage(passwordChangeMessage(), change, again);
  if (choice === change) await changePasswordInBrowser();
  if (choice === again) resume();
}

let showing = false;

/**
 * Tells the person the account must change its password, with a button that opens
 * the web app's page. One notice at a time, however many requests were refused.
 * It never throws and never blocks the caller on the answer.
 */
export function offerPasswordChange(): void {
  if (showing) return;
  showing = true;
  void ask()
    .catch(() => undefined)
    .finally(() => {
      showing = false;
    });
}

/**
 * A markdown link to the page, for the chat participant. Nothing for another
 * error, or for an address the connection settings would refuse.
 */
export function passwordChangeLink(
  error: unknown,
  frontendUrl: string | undefined,
): string | undefined {
  if (!isPasswordChangeRequired(error)) return undefined;
  const page = passwordChangePageUrl(frontendUrl ?? FRONTEND_CLOUD_URL);
  return page === undefined ? undefined : `[${vscode.l10n.t('Change password')}](${page})`;
}
