import * as vscode from 'vscode';

import type { AgentWorktree, WorktreeBlocker, WorktreeRemoval } from '../core/worktree-setup.types';

interface ManageWorktreesPorts {
  list(): Promise<readonly AgentWorktree[]>;
  remove(worktreePath: string): Promise<WorktreeRemoval>;
}

interface WorktreeChoice extends vscode.QuickPickItem {
  readonly worktree: AgentWorktree;
}

function reasonText(blocker: WorktreeBlocker): string {
  switch (blocker) {
    case 'in-use':
      return vscode.l10n.t('In use');
    case 'locked':
      return vscode.l10n.t('Locked with git');
    case 'uncommitted':
      return vscode.l10n.t('Has uncommitted changes');
    case 'unpushed':
      return vscode.l10n.t('Has commits that are on no other branch and not pushed');
    case 'nested-repository':
      return vscode.l10n.t('Contains another repository');
    case 'unreadable':
      return vscode.l10n.t('Could not be checked');
  }
}

function keptText(blocker: WorktreeBlocker): string {
  return vscode.l10n.t('The worktree was kept. Reason: {0}', reasonText(blocker));
}

async function confirmed(worktree: AgentWorktree): Promise<boolean> {
  const remove = vscode.l10n.t('Remove worktree');
  const choice = await vscode.window.showWarningMessage(
    vscode.l10n.t('Remove the worktree {0}?', worktree.path),
    {
      modal: true,
      detail: vscode.l10n.t(
        'Its folder is deleted, with the ignored files in it, such as copied settings and build output. Links are removed without touching what they point to. Its branch stays.',
      ),
    },
    remove,
  );
  return choice === remove;
}

/** Lists the agent's worktrees and removes the one the user picks and confirms, when it is safe. */
export async function manageWorktrees(ports: ManageWorktreesPorts): Promise<void> {
  const worktrees = await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: vscode.l10n.t('Checking the agent worktrees'),
    },
    () => ports.list(),
  );
  if (worktrees.length === 0) {
    void vscode.window.showInformationMessage(
      vscode.l10n.t('The agent has no worktrees for this folder.'),
    );
    return;
  }
  const choice = await vscode.window.showQuickPick(
    worktrees.map((worktree): WorktreeChoice => ({
      label: worktree.branch ?? worktree.path,
      description:
        worktree.blocker === undefined
          ? vscode.l10n.t('Finished, can be removed')
          : reasonText(worktree.blocker),
      detail: worktree.path,
      worktree,
    })),
    { title: vscode.l10n.t('Agent worktrees: pick one to remove') },
  );
  if (choice === undefined) return;
  const { worktree } = choice;
  if (worktree.blocker !== undefined) {
    void vscode.window.showWarningMessage(keptText(worktree.blocker));
    return;
  }
  if (!(await confirmed(worktree))) return;
  const result = await ports.remove(worktree.path);
  void (result.removed
    ? vscode.window.showInformationMessage(vscode.l10n.t('The worktree was removed.'))
    : vscode.window.showWarningMessage(keptText(result.blocker)));
}
