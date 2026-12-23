import * as vscode from 'vscode';

import type { SpecStep, SpecStepState } from '../core/spec-document.types';
import type { SpecOutcome, SpecOutcomeCode } from './spec-service.types';

export interface SpecMessage {
  readonly severity: 'info' | 'warning';
  readonly text: string;
  /** Whether "Next step" leads on from here. */
  readonly next?: boolean;
}

/** The end of a check's output is where it says why; a notification has room for little. */
const DETAIL_CHARACTERS = 300;

export function specStepLabel(step: SpecStep): string {
  if (step === 'requirements') return vscode.l10n.t('Requirements');
  return step === 'design' ? vscode.l10n.t('Design') : vscode.l10n.t('Task list');
}

export function specStateLabel(state: SpecStepState): string {
  switch (state) {
    case 'approved':
      return vscode.l10n.t('Approved by you');
    case 'draft':
      return vscode.l10n.t('Read and approve');
    case 'missing':
      return vscode.l10n.t('Not written yet');
    case 'outdated':
      return vscode.l10n.t('Out of date: an earlier file changed');
  }
}

const info = (text: string, next = false): SpecMessage => ({ severity: 'info', text, next });
const warning = (text: string): SpecMessage => ({ severity: 'warning', text });

function progressMessage({ code, key, step, task }: SpecOutcome): SpecMessage | undefined {
  switch (code) {
    case 'all-done':
      return info(vscode.l10n.t('Every task of "{0}" is done.', key?.name ?? ''));
    case 'approved':
      return info(vscode.l10n.t('{0}: approved.', specStepLabel(step ?? 'requirements')), true);
    case 'written':
      return info(
        vscode.l10n.t(
          '{0}: written. Read the file, change what is wrong, then go to the next step to approve it.',
          specStepLabel(step ?? 'requirements'),
        ),
        true,
      );
    case 'ticked':
      return info(vscode.l10n.t('Task done: {0}', task?.title ?? ''), true);
    default:
      return undefined;
  }
}

function taskMessage({ code, detail, key, task }: SpecOutcome): SpecMessage | undefined {
  const title = task?.title ?? '';
  switch (code) {
    case 'changed-meanwhile':
      return warning(
        vscode.l10n.t(
          'The files of "{0}" changed during the work, so the task was not ticked. Approve them again, then mark the task as done.',
          key?.name ?? '',
        ),
      );
    case 'check-failed':
      return warning(
        vscode.l10n.t(
          'The check did not pass, so this task stays open: {0}. {1}',
          title,
          (detail ?? '').slice(-DETAIL_CHARACTERS),
        ),
      );
    case 'check-refused':
      return warning(
        vscode.l10n.t('The check was not allowed to run, so this task stays open: {0}', title),
      );
    case 'not-confirmed':
      return info(vscode.l10n.t('This task stays open: {0}', title));
    default:
      return undefined;
  }
}

function plainMessages(): Partial<Record<SpecOutcomeCode, SpecMessage>> {
  const order = warning(
    vscode.l10n.t('Approve the files of this spec in order first: requirements, design, tasks.'),
  );
  const failed = warning(vscode.l10n.t('The run failed. The conversation shows why.'));
  const ended = warning(vscode.l10n.t('The run ended before the work was finished.'));
  return {
    'already-done': info(vscode.l10n.t('That task is already done.')),
    'answer-busy': info(
      vscode.l10n.t('Another request is still running. Try the spec again when it has finished.'),
    ),
    'answer-failed': failed,
    'answer-no-answer': ended,
    'answer-no-document': warning(
      vscode.l10n.t('ClawAI did not return a file. Its answer is in the conversation.'),
    ),
    'answer-no-tasks': warning(
      vscode.l10n.t('The list has no tasks. A task is a line that starts with "- [ ]".'),
    ),
    'answer-not-read-only': warning(
      vscode.l10n.t('ClawAI could not switch to Plan mode, so nothing was written.'),
    ),
    'answer-too-long': warning(
      vscode.l10n.t('The file is too long to save. Ask for a shorter one, or split the idea.'),
    ),
    'approval-earlier-step': order,
    'approval-hidden-characters': warning(
      vscode.l10n.t('The file has invisible characters. Remove them, then approve it.'),
    ),
    'approval-missing': warning(vscode.l10n.t('This file is no longer there.')),
    'approval-stale': warning(
      vscode.l10n.t('The file changed while you were deciding. Read it again, then approve it.'),
    ),
    busy: info(vscode.l10n.t('Another step of a spec is still running.')),
    'no-folder': info(vscode.l10n.t('Open a workspace before running ClawAI.')),
    'no-such-task': warning(vscode.l10n.t('That task is no longer in the list.')),
    'not-approved': order,
    'not-written': info(vscode.l10n.t('The file was not saved.')),
    'plan-mode': warning(
      vscode.l10n.t('Plan mode cannot change files. Choose another mode to run the tasks.'),
    ),
    'run-ended': ended,
    'run-failed': failed,
    'tick-edited': warning(
      vscode.l10n.t('You changed the list while saving it. Approve the task list again.'),
    ),
  };
}

/** What to tell the user after a step; nothing when they stopped it themselves. */
export function specOutcomeMessage(outcome: SpecOutcome): SpecMessage | undefined {
  return progressMessage(outcome) ?? taskMessage(outcome) ?? plainMessages()[outcome.code];
}
