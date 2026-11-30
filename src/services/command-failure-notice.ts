import * as vscode from 'vscode';

import { agentOperationErrorMessage } from '../backend/backend-error-message';
import { refusalCodeOf } from '../core/limit-refusal';

import { offerLimitAction } from './limit-refusal-notice';

/**
 * Runs a command body and, if it throws, tells the person why in a
 * notification instead of letting the rejection reach VS Code's generic
 * "command failed" path. Signed-out is the common case: the backend refuses
 * with "Connect to ClawAI to continue.", which is a state, not a crash. A limit
 * refusal is one warning that carries the upgrade or top-up button.
 */
export async function withFailureNotice(run: () => Promise<void>): Promise<void> {
  try {
    await run();
  } catch (error: unknown) {
    if (offerLimitAction(refusalCodeOf(error))) return;
    await vscode.window.showErrorMessage(agentOperationErrorMessage(error));
  }
}

/**
 * For a command with its own failure handling (compaction, a side question):
 * only a limit refusal is turned into the warning with its action; every other
 * failure goes on to the caller as before.
 */
export async function withLimitNotice(run: () => Promise<void>): Promise<void> {
  try {
    await run();
  } catch (error: unknown) {
    if (!offerLimitAction(refusalCodeOf(error))) throw error;
  }
}
