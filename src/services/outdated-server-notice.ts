import * as vscode from 'vscode';

import { RUNTIME_START_MINIMUM_SERVER_VERSION } from '../core/runtime/runtime-chat-route.constants';

/** Tells the user their server is old. It informs only: nothing is blocked, and nothing waits for an answer. */
export function showOutdatedServerNotice(): void {
  void vscode.window.showWarningMessage(
    vscode.l10n.t(
      'Your ClawAI server is too old for the new agent engine, so the older one is used until the server is updated to version {0} or newer.',
      RUNTIME_START_MINIMUM_SERVER_VERSION,
    ),
  );
}

/** A server that has Runtime V2 but lacks what one turn needs. */
export function showUnsupportedTurnNotice(): void {
  void vscode.window.showWarningMessage(
    vscode.l10n.t(
      'Your ClawAI server does not support this in the new agent engine yet, so the older one is used until the server is updated.',
    ),
  );
}
