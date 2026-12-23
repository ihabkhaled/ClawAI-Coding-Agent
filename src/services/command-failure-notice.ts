import * as vscode from 'vscode';

import { agentOperationErrorMessage } from '../backend/backend-error-message';
import { refusalCodeOf } from '../core/limit-refusal';
import { isPasswordChangeRequired } from '../core/password-change';

import { offerLimitAction } from './limit-refusal-notice';
import { offerPasswordChange } from './password-change-notice';

/** A refusal about the account is one warning with its action; false for any other failure. */
export function offerAccountAction(error: unknown): boolean {
  if (!isPasswordChangeRequired(error)) return offerLimitAction(refusalCodeOf(error));
  offerPasswordChange();
  return true;
}

/**
 * Runs a command body and, if it throws, tells the person why in a
 * notification instead of letting the rejection reach VS Code's generic
 * "command failed" path. Signed-out is the common case: the backend refuses
 * with "Connect to ClawAI to continue.", which is a state, not a crash. A limit
 * refusal is one warning that carries the upgrade or top-up button, and an account
 * that must change its password gets the button that opens the page.
 */
export async function withFailureNotice(run: () => Promise<void>): Promise<void> {
  try {
    await run();
  } catch (error: unknown) {
    if (offerAccountAction(error)) return;
    await vscode.window.showErrorMessage(agentOperationErrorMessage(error));
  }
}

/**
 * For a command with its own failure handling (compaction, a side question):
 * only a refusal about the account is turned into the warning with its action; every other
 * failure goes on to the caller as before.
 */
export async function withLimitNotice(run: () => Promise<void>): Promise<void> {
  try {
    await run();
  } catch (error: unknown) {
    if (!offerAccountAction(error)) throw error;
  }
}
