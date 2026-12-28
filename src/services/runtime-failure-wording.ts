import * as vscode from 'vscode';

import { passwordChangeMessage } from '../backend/backend-error-message';
import { limitRefusalMessage } from '../backend/limit-refusal-messages';
import { PASSWORD_CHANGE_REQUIRED_CODE } from '../core/password-change.constants';
import {
  STUCK_FAILURE_CODE,
  STUCK_MESSAGE_PATTERN,
} from '../core/runtime/runtime-repetition.constants';
import { RUNTIME_BUDGET_EXHAUSTED_CODE } from '../core/runtime/runtime-run-state.constants';

/**
 * The translated sentence for a failure whose English text the core wrote.
 *
 * A quota, plan or credit refusal says what ran out, so it is never worded as a
 * busy model or a missing permission; a stuck run names the repeated call.
 * Returns `undefined` for any other failure, which keeps the backend's own
 * message.
 */
export function localizedFailure(code: string, message: string): string | undefined {
  const limit = limitRefusalMessage(code);
  if (limit !== undefined) return limit;
  if (code === PASSWORD_CHANGE_REQUIRED_CODE) return passwordChangeMessage();
  if (code === RUNTIME_BUDGET_EXHAUSTED_CODE) {
    return vscode.l10n.t(
      'The run used all the steps this effort level allows. The work so far is kept: send "continue" to carry on, or pick a higher effort.',
    );
  }
  if (code !== STUCK_FAILURE_CODE) return undefined;
  const match = STUCK_MESSAGE_PATTERN.exec(message);
  if (match === null) return undefined;
  return vscode.l10n.t(
    'The run was stopped: it made the same {0} {1} call {2} times and nothing changed.',
    match[1] ?? '',
    match[2] ?? '',
    match[3] ?? '',
  );
}
