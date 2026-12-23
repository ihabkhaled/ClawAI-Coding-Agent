import * as vscode from 'vscode';

import { FILE_CREATION_MAX_SOURCE_CHARS } from '../core/file-creation.constants';

import type { FileCreationProblem } from '../core/file-creation.types';

/** One translated sentence per reason a file was not created. */
const MESSAGES: Readonly<Record<FileCreationProblem, () => string>> = {
  'switched-off': () => vscode.l10n.t('Creating files with ClawAI is off.'),
  untrusted: () =>
    vscode.l10n.t('Trust this workspace first: ClawAI creates no files in an untrusted one.'),
  'unsafe-path': () =>
    vscode.l10n.t('Use a plain file name or a relative path inside the workspace.'),
  'protected-path': () =>
    vscode.l10n.t(
      'That place is protected, because a file there could run code or change what ClawAI may do. Choose another folder.',
    ),
  'unknown-format': () => vscode.l10n.t('ClawAI cannot create that format.'),
  'format-mismatch': () => vscode.l10n.t('The file name ends in a different format.'),
  'already-exists': () =>
    vscode.l10n.t('A file with that name already exists. Choose another name.'),
  'no-source': () => vscode.l10n.t('Select some text or open a chat with an answer first.'),
  'binary-source': () => vscode.l10n.t('The source is not text.'),
  'empty-source': () => vscode.l10n.t('Select some text or open a chat with an answer first.'),
  'source-too-large': () =>
    vscode.l10n.t(
      'The text is longer than {0} characters. Split it into smaller files.',
      String(FILE_CREATION_MAX_SOURCE_CHARS),
    ),
  'secret-in-source': () =>
    vscode.l10n.t('The text still contains a password or key, so nothing was sent. Remove it.'),
  'old-server': () =>
    vscode.l10n.t(
      'This ClawAI server is too old to create files. Ask its administrator to update it.',
    ),
  busy: () =>
    vscode.l10n.t('ClawAI is already creating as many files as it allows. Try again in a moment.'),
  refused: () => vscode.l10n.t('The ClawAI server did not accept this text for this format.'),
  failed: () => vscode.l10n.t('The ClawAI server could not create the file.'),
  'timed-out': () =>
    vscode.l10n.t(
      'The file was not ready in time and was not saved here. It may still appear in your ClawAI files.',
    ),
  expired: () => vscode.l10n.t('The finished file expired before it was fetched. Create it again.'),
  'bad-file': () =>
    vscode.l10n.t('The server did not send a valid file of that format, so nothing was saved.'),
  'file-too-large': () =>
    vscode.l10n.t('The finished file is larger than the limit, so nothing was saved.'),
};

export function fileCreationMessage(problem: FileCreationProblem): string {
  return MESSAGES[problem]();
}
