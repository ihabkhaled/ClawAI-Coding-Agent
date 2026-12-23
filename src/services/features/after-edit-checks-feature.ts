import * as vscode from 'vscode';
import { z } from 'zod';

import { VscodeDocumentFormatter } from '../../infrastructure/vscode-document-formatter';
import { VscodeEditorProblems } from '../../infrastructure/vscode-editor-problems';
import { AfterEditService } from '../after-edit-service';
import { userSetting } from '../feature-settings';

import type { FeatureHost, RegisterFeature } from '../feature-host.types';

function tellStopped(host: FeatureHost, paths: readonly string[]): void {
  const message = vscode.l10n.t(
    'ClawAI stopped repairing after 3 rounds. The editor still reports new errors in: {0}',
    paths.join(', '),
  );
  host.chatView.postNotice(message).catch((error: unknown) => {
    host.logger.error(`The after-edit notice was not shown: ${String(error)}`);
  });
}

/** Gives the agent the errors its edits added, and formats those edits when the user asked for it. */
export const registerAfterEditChecks: RegisterFeature = (host) => {
  const { transactions } = host.studio;
  const { safeEdits } = host;
  // One owner: a second feature taking either slot would silently cut the first one off.
  if (transactions.aftercare !== undefined || safeEdits.aftercare !== undefined) {
    throw new Error('Two features claim the after-edit checks.');
  }
  const problems = new VscodeEditorProblems();
  const aftercare = new AfterEditService({
    problems,
    formatter: new VscodeDocumentFormatter(),
    isTrusted: () => vscode.workspace.isTrusted,
    checksProblems: () => userSetting('afterEdit.checkProblems', z.boolean(), true),
    formatsFiles: () => userSetting('afterEdit.format', z.boolean(), false),
    stopped: (paths) => {
      tellStopped(host, paths);
    },
  });
  transactions.aftercare = aftercare;
  safeEdits.aftercare = aftercare;
  return [
    problems,
    {
      dispose: () => {
        transactions.aftercare = undefined;
        safeEdits.aftercare = undefined;
      },
    },
  ];
};
