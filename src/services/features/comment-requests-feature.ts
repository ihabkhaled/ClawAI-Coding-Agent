import * as vscode from 'vscode';
import { z } from 'zod';

import { CommentRequestRunner } from '../comment-request-runner';
import { CommentRequestWatcher } from '../comment-request-watcher';
import { userSetting } from '../feature-settings';

import type { RegisterFeature } from '../feature-host.types';

function active(): boolean {
  return vscode.workspace.isTrusted && userSetting('commentRequests.enabled', z.boolean(), false);
}

/**
 * "Ask from a code comment": a comment the user types that ends in `AI!` or
 * `AI?` starts a run when they save. Off by default. While it is off or the
 * workspace is not trusted, nothing listens to the editor.
 */
export const registerCommentRequests: RegisterFeature = (host) => {
  const runner = new CommentRequestRunner(host, active);
  let watcher: CommentRequestWatcher | undefined;
  const refresh = (): void => {
    if (!active()) {
      watcher?.dispose();
      watcher = undefined;
      return;
    }
    watcher ??= new CommentRequestWatcher((saved) => {
      void runner.handle(saved);
    });
  };
  refresh();
  return [
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('clawAI.commentRequests')) refresh();
    }),
    vscode.workspace.onDidGrantWorkspaceTrust(refresh),
    { dispose: () => watcher?.dispose() },
  ];
};
