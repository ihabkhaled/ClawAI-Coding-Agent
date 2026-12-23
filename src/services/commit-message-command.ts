import path from 'node:path';

import * as vscode from 'vscode';

import { buildCommitPrompt, isPartial, parseCommitMessage } from '../core/commit-message';
import { isPathInside } from '../core/path-inside';
import { sourceControlFolder } from '../infrastructure/vscode-git-repositories';

import { withFailureNotice } from './command-failure-notice';

import type { CommitChange, CommitChangeCoverage } from '../core/commit-message.types';
import type { GitRepositoryView } from '../infrastructure/vscode-git-repositories.types';
import type {
  CommitMessageDependencies,
  CommitMessageSource,
} from './commit-message-command.types';

/** Not awaited: an open notification must not keep the command busy. */
function notice(message: string): void {
  void vscode.window.showInformationMessage(message);
}

function sameFolder(one: string, other: string): boolean {
  return isPathInside(one, other) && isPathInside(other, one);
}

async function pickRepository(
  repositories: readonly GitRepositoryView[],
): Promise<GitRepositoryView | undefined> {
  const items = [...repositories]
    .sort((one, other) => Number(other.ui.selected) - Number(one.ui.selected))
    .map((repository) => ({
      label: path.basename(repository.rootUri.fsPath),
      description: repository.rootUri.fsPath,
      repository,
    }));
  const picked = await vscode.window.showQuickPick(items, {
    placeHolder: vscode.l10n.t('Choose the repository to write a commit message for'),
  });
  return picked?.repository;
}

/** The repository whose button was pressed. Never another one: a miss is an error, not a guess. */
async function chooseRepository(
  deps: CommitMessageDependencies,
  argument: unknown,
): Promise<GitRepositoryView | undefined> {
  const repositories = await deps.repositories();
  if (repositories === undefined) {
    throw new Error(
      vscode.l10n.t(
        'The built-in Git extension is not available, so there is no message box to fill.',
      ),
    );
  }
  const pressed = sourceControlFolder(argument);
  if (pressed !== undefined) {
    const match = repositories.find(({ rootUri }) => sameFolder(rootUri.fsPath, pressed));
    if (match === undefined) throw new Error(vscode.l10n.t('That repository is no longer open.'));
    return match;
  }
  if (repositories.length === 0) throw new Error(vscode.l10n.t('No Git repository is open.'));
  return repositories.length === 1 ? repositories[0] : pickRepository(repositories);
}

/** Undefined when the user cancelled. */
async function withCancel<T>(
  task: (signal: AbortSignal) => Promise<T>,
): Promise<{ readonly value: T } | undefined> {
  return vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: vscode.l10n.t('Writing a commit message'),
      cancellable: true,
    },
    async (_progress, token) => {
      const abort = new AbortController();
      const cancelled = token.onCancellationRequested(() => {
        abort.abort();
      });
      if (token.isCancellationRequested) abort.abort();
      try {
        const value = await task(abort.signal);
        return abort.signal.aborted ? undefined : { value };
      } catch (error: unknown) {
        if (abort.signal.aborted) return undefined;
        throw error;
      } finally {
        cancelled.dispose();
      }
    },
  );
}

function isEmpty(change: CommitChange): boolean {
  const untracked = change.status.split('\n').some((line) => line.startsWith('? '));
  return change.diff.trim().length === 0 && !untracked;
}

/** What is staged; what is not staged when nothing is; undefined when there is neither. */
async function readSource(
  deps: CommitMessageDependencies,
  folder: string,
  signal: AbortSignal,
): Promise<CommitMessageSource | undefined> {
  const isExcluded = await deps.exclusions(folder, signal);
  const staged = await deps.readChange(folder, 'staged', signal);
  if (!isEmpty(staged)) return { scope: 'staged', change: staged, isExcluded };
  signal.throwIfAborted();
  const change = await deps.readChange(folder, 'working-tree', signal);
  return isEmpty(change) ? undefined : { scope: 'working-tree', change, isExcluded };
}

async function confirmed(message: string, action: string): Promise<boolean> {
  const answer = await vscode.window.showInformationMessage(
    message,
    { modal: true, detail: vscode.l10n.t('ClawAI does not stage or commit anything.') },
    action,
  );
  return answer === action;
}

/** The question for the model, or undefined when the user has already been told why there is none. */
function preparePrompt(
  source: CommitMessageSource,
  hint: string,
): { readonly prompt: string; readonly coverage: CommitChangeCoverage } | undefined {
  const built = buildCommitPrompt({ ...source, hint });
  if (built.ok) return built;
  void vscode.window.showWarningMessage(
    built.reason === 'secret'
      ? vscode.l10n.t(
          'The change, or the text in the message box, looks like it holds a secret, so nothing was sent to a model. Remove the secret and try again.',
        )
      : vscode.l10n.t(
          'None of the changed files may be sent to a model, so no message was written.',
        ),
  );
  return undefined;
}

function readyMessage(coverage: CommitChangeCoverage): string {
  if (coverage.truncated) {
    return vscode.l10n.t(
      'The change is too large to read whole, so only the start of it was read. Check the commit message.',
    );
  }
  if (isPartial(coverage)) {
    return vscode.l10n.t(
      'Only part of the change was read ({0} of {1} files in full), so check the commit message.',
      String(coverage.readFiles),
      String(coverage.totalFiles),
    );
  }
  return vscode.l10n.t('The commit message is ready. Check it before you commit.');
}

/** Fills the box and keeps the way back open for as long as the notification is. */
async function fillBox(
  repository: GitRepositoryView,
  message: string,
  coverage: CommitChangeCoverage,
): Promise<void> {
  const box = repository.inputBox;
  const before = box.value;
  box.value = message;
  const undo = vscode.l10n.t('Undo');
  const text = readyMessage(coverage);
  const answer = isPartial(coverage)
    ? await vscode.window.showWarningMessage(text, undo)
    : await vscode.window.showInformationMessage(text, undo);
  if (answer !== undo) return;
  if (box.value === message) box.value = before;
  else notice(vscode.l10n.t('The message was edited after ClawAI wrote it, so it was not undone.'));
}

/** The user typed while the model was working: their text stays unless they say otherwise. */
async function offerInstead(
  repository: GitRepositoryView,
  message: string,
  coverage: CommitChangeCoverage,
): Promise<void> {
  const replace = vscode.l10n.t('Use the new message');
  const answer = await vscode.window.showInformationMessage(
    vscode.l10n.t('The message box changed while ClawAI was writing, so your text was kept.'),
    replace,
  );
  if (answer === replace) await fillBox(repository, message, coverage);
}

async function writeCommitMessage(
  deps: CommitMessageDependencies,
  argument: unknown,
): Promise<void> {
  const repository = await chooseRepository(deps, argument);
  if (repository === undefined) return;
  const read = await withCancel((signal) => readSource(deps, repository.rootUri.fsPath, signal));
  if (read === undefined) return;
  if (read.value === undefined) {
    notice(vscode.l10n.t('There are no changes to describe.'));
    return;
  }
  const unstagedRefused =
    read.value.scope === 'working-tree' &&
    !(await confirmed(
      vscode.l10n.t('Nothing is staged. Write the message from the changes that are not staged?'),
      vscode.l10n.t('Use unstaged changes'),
    ));
  if (unstagedRefused) return;

  const typed = repository.inputBox.value;
  const prepared = preparePrompt(read.value, typed);
  if (prepared === undefined) return;
  const hintRefused =
    typed.trim().length > 0 &&
    !(await confirmed(
      vscode.l10n.t('The message box already has text. Use it as a hint and replace it?'),
      vscode.l10n.t('Use as a hint'),
    ));
  if (hintRefused) return;

  const answer = await withCancel((signal) => deps.ask(prepared.prompt, signal));
  if (answer === undefined) return;
  const message = parseCommitMessage(answer.value);
  if (message === undefined) {
    throw new Error(
      vscode.l10n.t('The model did not give a usable commit message. Nothing was changed.'),
    );
  }
  const show = repository.inputBox.value === typed ? fillBox : offerInstead;
  void withFailureNotice(() => show(repository, message, prepared.coverage));
}

/**
 * `clawAI.writeCommitMessage`: puts a message for the staged change in the
 * message box of one repository. It only reads Git; the user commits. One run
 * at a time, because each is a question on the user's own meter.
 */
export function registerCommitMessageCommand(deps: CommitMessageDependencies): vscode.Disposable {
  let running = false;
  return vscode.commands.registerCommand('clawAI.writeCommitMessage', (argument?: unknown) =>
    withFailureNotice(async () => {
      if (!vscode.workspace.isTrusted) {
        notice(vscode.l10n.t('Writing a commit message needs a trusted workspace.'));
        return;
      }
      if (running) {
        notice(vscode.l10n.t('A commit message is already being written.'));
        return;
      }
      running = true;
      try {
        await writeCommitMessage(deps, argument);
      } finally {
        running = false;
      }
    }),
  );
}
