import * as vscode from 'vscode';

import { refusalCodeOf } from '../core/limit-refusal';
import { isPasswordChangeRequired } from '../core/password-change';
import { RuntimeStreamClosedError } from '../core/runtime/runtime-stream-resume';

import { BackendRequestError, BackendSessionExpiredError } from './backend-errors';
import { limitRefusalMessage } from './limit-refusal-messages';
import { ZeroRetentionRefusedError } from './zero-retention-guard';
import { zeroRetentionRefusalMessage } from './zero-retention-messages';

export function sessionBoundaryMessage(error: Error): string {
  return error instanceof BackendSessionExpiredError
    ? vscode.l10n.t('Your ClawAI session expired. Reconnect to continue.')
    : error.message;
}

/** The one sentence for an account that must change its password, on every surface. */
export function passwordChangeMessage(): string {
  return vscode.l10n.t(
    'You must change your ClawAI password in the web app before you can continue.',
  );
}

/** The translated sentence for a refusal about the account: a limit, or a password to change. */
export function accountRefusalMessage(error: unknown): string | undefined {
  return isPasswordChangeRequired(error)
    ? passwordChangeMessage()
    : limitRefusalMessage(refusalCodeOf(error));
}

export function connectionOperationErrorMessage(error: unknown): string {
  if (error instanceof BackendSessionExpiredError) {
    return sessionBoundaryMessage(error);
  }
  const refusal = accountRefusalMessage(error);
  if (refusal !== undefined) return refusal;
  if (error instanceof BackendRequestError && error.status === 0) {
    return vscode.l10n.t(
      'ClawAI backend is unavailable. Check the app address or start the services, then retry.',
    );
  }
  return error instanceof Error ? error.message : vscode.l10n.t('ClawAI operation failed.');
}

export function agentOperationErrorMessage(error: unknown): string {
  if (error instanceof ZeroRetentionRefusedError) return zeroRetentionRefusalMessage(error.feature);
  const refusal = accountRefusalMessage(error);
  if (refusal !== undefined) return refusal;
  if (error instanceof RuntimeStreamClosedError) {
    return vscode.l10n.t('ClawAI live stream closed before the request completed.');
  }
  return error instanceof BackendSessionExpiredError
    ? sessionBoundaryMessage(error)
    : error instanceof Error
      ? error.message
      : vscode.l10n.t('ClawAI operation failed.');
}
