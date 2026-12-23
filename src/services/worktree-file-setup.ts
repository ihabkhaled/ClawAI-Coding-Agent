import * as vscode from 'vscode';

import { looksSecret, planCopies } from '../core/worktree-setup';
import { WORKTREE_INCLUDE_FILE } from '../core/worktree-setup.constants';
import { copyIncludedFiles, findIncludedFiles } from '../infrastructure/worktree-file-copier';

import type { CopyCandidate, LeftOutFile } from '../core/worktree-setup.types';
import type { CreatedWorktree } from '../infrastructure/worktree-preparation';

/** Names shown in one notification; the log has all of them. */
const NAMED_FILES = 5;

interface CopyChoice extends vscode.QuickPickItem {
  readonly file: CopyCandidate;
}

interface WorktreeFileSetupPorts {
  /** Read on every worktree from the USER settings. */
  readonly allowSecrets: () => boolean;
  readonly log: (message: string, details: unknown) => void;
}

/** The first few names of a list, and how many more there are. */
export function namesOf(paths: readonly string[]): string {
  const shown = paths.slice(0, NAMED_FILES).join(', ');
  const more = paths.length - NAMED_FILES;
  return more > 0 ? `${shown} (+${String(more)})` : shown;
}

function kilobytes(bytes: number): string {
  return `${String(Math.ceil(bytes / 1_024))} KB`;
}

/**
 * Offers the ignored files the repository names, and copies what the user picks.
 *
 * The repository can only propose. The user sees every file with its size
 * before anything is read, and an answer is used again in this window only for
 * the very same list: same files, sizes and times.
 */
export class WorktreeFileSetup {
  private readonly answers = new Map<string, readonly string[]>();
  private readonly told = new Set<string>();

  constructor(private readonly ports: WorktreeFileSetupPorts) {}

  async run(created: CreatedWorktree, signal: AbortSignal): Promise<void> {
    const scan = await findIncludedFiles(created.source, created.path, signal);
    if (scan.kind === 'none') return;
    if (scan.kind === 'unusable') {
      this.tell(
        vscode.l10n.t(
          '{0} was not used. It must be an ordinary file of at most 64 KB at the top of the repository.',
          WORKTREE_INCLUDE_FILE,
        ),
      );
      return;
    }
    const plan = planCopies(scan.candidates, this.ports.allowSecrets());
    const chosen =
      plan.files.length === 0 ? [] : await this.ask(created.source, plan.files, signal);
    signal.throwIfAborted();
    const report = await copyIncludedFiles(created.source, created.path, chosen, signal);
    if (report.copied.length > 0)
      void vscode.window.showInformationMessage(
        vscode.l10n.t(
          'Ignored files copied into the new worktree: {0}',
          String(report.copied.length),
        ),
      );
    this.report([...scan.leftOut, ...plan.leftOut, ...report.leftOut]);
  }

  private async ask(
    source: string,
    files: readonly CopyCandidate[],
    signal: AbortSignal,
  ): Promise<readonly CopyCandidate[]> {
    const list = JSON.stringify([source, files]);
    const before = this.answers.get(list);
    if (before !== undefined) return files.filter((file) => before.includes(file.path));
    const picked = await this.pick(files, signal);
    // Closing the list copies nothing, and the next worktree asks again.
    if (picked === undefined) return [];
    this.answers.set(
      list,
      picked.map(({ file }) => file.path),
    );
    return picked.map(({ file }) => file);
  }

  private async pick(
    files: readonly CopyCandidate[],
    signal: AbortSignal,
  ): Promise<readonly CopyChoice[] | undefined> {
    const cancellation = new vscode.CancellationTokenSource();
    const cancel = (): void => {
      cancellation.cancel();
    };
    signal.addEventListener('abort', cancel, { once: true });
    try {
      signal.throwIfAborted();
      const total = files.reduce((sum, file) => sum + file.size, 0);
      return await vscode.window.showQuickPick(
        files.map((file): CopyChoice => {
          const secret = looksSecret(file.path);
          return {
            label: file.path,
            description: kilobytes(file.size),
            // A likely secret is never ticked for the user, even once the setting allows it.
            picked: !secret,
            file,
            ...(secret ? { detail: vscode.l10n.t('May hold a secret') } : {}),
          };
        }),
        {
          canPickMany: true,
          ignoreFocusOut: true,
          title: vscode.l10n.t(
            'Copy ignored files into the new worktree? ({0} files, {1})',
            String(files.length),
            kilobytes(total),
          ),
          placeHolder: vscode.l10n.t(
            'Named in {0}. Nothing is overwritten. You are asked again when this list changes.',
            WORKTREE_INCLUDE_FILE,
          ),
        },
        cancellation.token,
      );
    } finally {
      signal.removeEventListener('abort', cancel);
      cancellation.dispose();
    }
  }

  private report(leftOut: readonly LeftOutFile[]): void {
    if (leftOut.length === 0) return;
    this.ports.log('Files left out of a new worktree', leftOut.slice(0, 200));
    const secrets = leftOut.filter(({ reason }) => reason === 'secret').map(({ path }) => path);
    const others = leftOut.filter(({ reason }) => reason !== 'secret').map(({ path }) => path);
    if (secrets.length > 0)
      this.tell(
        vscode.l10n.t(
          'Not copied into the new worktree because they may hold secrets: {0}. The setting {1} lets you choose them.',
          namesOf(secrets),
          'clawAI.worktree.copySecretFiles',
        ),
      );
    if (others.length > 0)
      this.tell(
        vscode.l10n.t(
          'Not copied into the new worktree: {0}. The worktree still works; the log says why.',
          namesOf(others),
        ),
      );
  }

  /** Once per window for the same text: several agents often start together. */
  private tell(message: string): void {
    if (this.told.has(message)) return;
    this.told.add(message);
    void vscode.window.showWarningMessage(message);
  }
}
