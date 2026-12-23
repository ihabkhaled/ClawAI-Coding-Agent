import * as vscode from 'vscode';

import {
  agentOperationErrorMessage,
  passwordChangeMessage,
} from '../../backend/backend-error-message';
import { BackendRequestError, isBackendSessionBoundaryError } from '../../backend/backend-errors';
import { isPasswordChangeRequired } from '../../core/password-change';
import { changePasswordInBrowser, offerPasswordChange } from '../password-change-notice';
import {
  OPEN_PASSWORD_CHANGE_COMMAND,
  RESUME_AFTER_PASSWORD_CHANGE_COMMAND,
} from '../password-change-notice.constants';

import type { ExtensionSnapshot } from '../../core/extension-state';
import type { FeatureHost, RegisterFeature } from '../feature-host.types';

/** The web app closes every other session when a password changes, this editor's included. */
function needsSignIn(error: unknown): boolean {
  return (
    isBackendSessionBoundaryError(error) ||
    (error instanceof BackendRequestError && error.status === 401)
  );
}

/**
 * Restores the connection after the change.
 *
 * The token is renewed first, because one signed before the change is refused
 * until it expires. A session the change closed cannot be renewed, so the person
 * signs in again through the browser, as with any expired session.
 */
async function reconnect(host: FeatureHost): Promise<void> {
  try {
    await host.backend().renewSession();
  } catch (error: unknown) {
    if (!needsSignIn(error)) throw error;
    await host.coordinator.connect(host.configuration.read().backendUrl);
    return;
  }
  await host.coordinator.initialize();
}

async function resume(host: FeatureHost): Promise<void> {
  try {
    await reconnect(host);
    const { connected, lastError, user } = host.state.snapshot;
    // Still refused: the watcher below has already offered the page again.
    if (!connected || lastError !== undefined || user?.mustChangePassword === true) return;
    await vscode.window.showInformationMessage(
      vscode.l10n.t('Your account is ready. Send your request again.'),
    );
  } catch (error: unknown) {
    if (isPasswordChangeRequired(error)) offerPasswordChange();
    else await vscode.window.showErrorMessage(agentOperationErrorMessage(error));
  }
}

/**
 * Watches for the refusal where every surface already reports it: the profile
 * flag at sign-in, and the last error of a refused run, refresh or connection.
 */
function watcher(): (snapshot: ExtensionSnapshot) => void {
  let flagged = false;
  let refused = false;
  return (snapshot) => {
    const nowFlagged = snapshot.user?.mustChangePassword === true;
    const nowRefused = snapshot.lastError === passwordChangeMessage();
    const changed = (nowFlagged && !flagged) || (nowRefused && !refused);
    flagged = nowFlagged;
    refused = nowRefused;
    if (changed) offerPasswordChange();
  };
}

export const registerPasswordChange: RegisterFeature = (host) => {
  let resuming: Promise<void> | undefined;
  return [
    vscode.commands.registerCommand(OPEN_PASSWORD_CHANGE_COMMAND, changePasswordInBrowser),
    vscode.commands.registerCommand(RESUME_AFTER_PASSWORD_CHANGE_COMMAND, () => {
      resuming ??= resume(host).finally(() => {
        resuming = undefined;
      });
      return resuming;
    }),
    new vscode.Disposable(host.state.subscribe(watcher())),
  ];
};
