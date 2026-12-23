import * as vscode from 'vscode';
import { z } from 'zod';

import { splitNul } from '../../core/worktree-setup';
import { SUB_AGENT_WORKTREE_FOLDER } from '../../core/worktree-setup.constants';
import { worktreeGit } from '../../infrastructure/worktree-git';
import { worktreePreparation } from '../../infrastructure/worktree-preparation';
import { AgentWorktreeService } from '../agent-worktree-service';
import { userSetting } from '../feature-settings';
import { manageWorktrees } from '../manage-worktrees-command';
import { namesOf, WorktreeFileSetup } from '../worktree-file-setup';
import { runWorktreeSetup, worktreeSetupCommandSchema } from '../worktree-setup-command';

import type { CreatedWorktree } from '../../infrastructure/worktree-preparation';
import type { FeatureHost, RegisterFeature } from '../feature-host.types';

/** Files the set-up command left changed or new, ignored ones aside: they would count as the agent's. */
async function changedBySetup(worktree: string, signal: AbortSignal): Promise<readonly string[]> {
  const tracked = await worktreeGit(worktree, ['diff', '--name-only', '-z', 'HEAD'], { signal });
  const added = await worktreeGit(worktree, ['ls-files', '--others', '--exclude-standard', '-z'], {
    signal,
  });
  return [...splitNul(tracked), ...splitNul(added)];
}

async function runSetupCommand(
  host: FeatureHost,
  created: CreatedWorktree,
  signal: AbortSignal,
): Promise<void> {
  const command = userSetting('worktree.setupCommand', worktreeSetupCommandSchema, []);
  if (command.length === 0) return;
  const result = await runWorktreeSetup(host, command, created.rootKey, signal);
  if (result.kind === 'refused') {
    void vscode.window.showWarningMessage(
      vscode.l10n.t('The worktree set-up command was not allowed, so it did not run.'),
    );
    return;
  }
  if (result.kind === 'failed')
    void vscode.window.showWarningMessage(
      vscode.l10n.t('The worktree set-up command failed: {0}', result.detail),
    );
  const changed = await changedBySetup(created.path, signal);
  if (changed.length > 0)
    void vscode.window.showWarningMessage(
      vscode.l10n.t(
        "The worktree set-up command changed files that git does not ignore: {0}. They count as the agent's changes, and a sub-agent's work may be refused because of them.",
        namesOf(changed),
      ),
    );
}

/** Prepares each worktree the agent makes, and offers the clean-up of finished ones. */
export const registerWorktreeSetup: RegisterFeature = (host) => {
  const files = new WorktreeFileSetup({
    allowSecrets: () => userSetting('worktree.copySecretFiles', z.boolean(), false),
    log: (message, details) => {
      host.logger.info(message, details);
    },
  });
  // One question at a time when several agents start together.
  let copying: Promise<void> = Promise.resolve();
  const reported = (signal: AbortSignal, error: unknown): void => {
    if (signal.aborted) return;
    host.logger.warn('A new worktree could not be prepared', error);
    void vscode.window.showWarningMessage(
      vscode.l10n.t('The new worktree could not be prepared. It still works; see the log.'),
    );
  };
  const copy = (created: CreatedWorktree, signal: AbortSignal): Promise<void> => {
    copying = copying.then(async () => {
      try {
        signal.throwIfAborted();
        await files.run(created, signal);
      } catch (error) {
        reported(signal, error);
      }
    });
    return copying;
  };
  const stop = worktreePreparation.use(async (created, signal) => {
    if (!vscode.workspace.isTrusted) return;
    if (userSetting('worktree.copyIgnoredFiles', z.boolean(), false)) await copy(created, signal);
    try {
      signal.throwIfAborted();
      await runSetupCommand(host, created, signal);
    } catch (error) {
      reported(signal, error);
    }
  });
  const manage = async (): Promise<void> => {
    if (!vscode.workspace.isTrusted) {
      void vscode.window.showWarningMessage(
        vscode.l10n.t('Managing agent worktrees needs a trusted workspace.'),
      );
      return;
    }
    try {
      const service = new AgentWorktreeService({
        folder: host.workspaceScope.selectedFolder().uri.fsPath,
        subAgentRoot: vscode.Uri.joinPath(host.context.globalStorageUri, SUB_AGENT_WORKTREE_FOLDER)
          .fsPath,
        inUse: () => [
          ...worktreePreparation.paths(),
          ...(vscode.workspace.workspaceFolders ?? []).map(({ uri }) => uri.fsPath),
        ],
        onUnreadable: (error) => {
          host.logger.warn('An agent worktree could not be checked', error);
        },
      });
      await manageWorktrees({
        list: () => service.list(),
        remove: (worktreePath) => service.remove(worktreePath),
      });
    } catch (error) {
      host.logger.warn('The agent worktrees could not be managed', error);
      void vscode.window.showErrorMessage(
        vscode.l10n.t('The agent worktrees could not be listed or removed. See the log.'),
      );
    }
  };
  return [
    new vscode.Disposable(stop),
    vscode.commands.registerCommand('clawAI.manageWorktrees', manage),
  ];
};
