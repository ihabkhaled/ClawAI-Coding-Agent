import * as vscode from 'vscode';

import { sendPresence } from '../backend/presence-client';
import { PresenceLeaseFile } from '../infrastructure/presence-lease-file';

import { refreshAccountUsage } from './agent-data-service';
import { PresenceHeartbeatService } from './presence-heartbeat-service';
import { UsageRefresher } from './usage-refresher';

import type { AccountPresenceDependencies } from './register-account-presence.types';

/**
 * What the editor shares with the web app: that the person is online (the
 * heartbeat, while signed in and the editor runs, focused or not) and their
 * usage, fetched again after each run and on window focus. Both end when the
 * extension is deactivated.
 */
export function registerAccountPresence(parts: AccountPresenceDependencies): vscode.Disposable {
  const { coordinator, state } = parts;
  const lease = new PresenceLeaseFile(
    vscode.Uri.joinPath(parts.context.globalStorageUri, 'presence').fsPath,
  );
  const heartbeat = new PresenceHeartbeatService(state, {
    send: (signal) => sendPresence(coordinator.currentBackend().researchPost, signal),
    lease,
    log: (message) => {
      parts.logger.info(message);
    },
  });
  const usage = new UsageRefresher(state, () =>
    refreshAccountUsage(coordinator.currentBackend(), state),
  );
  const focus = vscode.window.onDidChangeWindowState((window) => {
    if (window.focused) usage.onFocus();
  });
  return vscode.Disposable.from(heartbeat, usage, focus);
}
