import * as vscode from 'vscode';

import { PROJECT_MEMORY_MAX_TEXT_CHARS } from '../sdk/project-memory.constants';

import type { ProjectMemoryNote } from '../sdk/project-memory.types';
import type { ProjectMemoryNotes } from './project-memory-notes';
import type { NoteSaveFailure } from './project-memory-notes.types';

interface NoteItem extends vscode.QuickPickItem {
  /** Absent on the "add" entry. */
  readonly note?: ProjectMemoryNote;
}

function failureMessage(reason: NoteSaveFailure): string {
  switch (reason) {
    case 'zero-retention':
      return vscode.l10n.t('Project notes cannot be saved while zero data retention is on.');
    case 'empty':
      return vscode.l10n.t('Write a note first.');
    case 'too-long':
      return vscode.l10n.t(
        'A project note can have at most {0} characters.',
        String(PROJECT_MEMORY_MAX_TEXT_CHARS),
      );
    case 'secret-shaped':
      return vscode.l10n.t('This note looks like it contains a secret, so it was not saved.');
    case 'full':
      return vscode.l10n.t('Project notes are full. Delete a note first.');
    case 'missing':
      return vscode.l10n.t('This project note no longer exists.');
    case 'not-final-answer':
    case 'not-written':
      return vscode.l10n.t('The project note could not be saved.');
  }
}

async function save(
  notes: ProjectMemoryNotes,
  root: string,
  text: string,
  id?: number,
): Promise<void> {
  const outcome = notes.save(root, text, id);
  if (outcome.saved) {
    await vscode.window.showInformationMessage(vscode.l10n.t('Project note saved.'));
    return;
  }
  await vscode.window.showWarningMessage(failureMessage(outcome.reason));
}

/** Lets the user write a note, or change one; what they confirm is what is saved. */
export async function writeProjectNote(
  notes: ProjectMemoryNotes,
  root: string,
  initial = '',
  id?: number,
): Promise<void> {
  const text = await vscode.window.showInputBox({
    title: vscode.l10n.t('Project note'),
    prompt: vscode.l10n.t(
      'One short fact about this project. It is kept on this computer and sent with later runs in this folder.',
    ),
    value: initial,
    ignoreFocusOut: true,
  });
  if (text !== undefined) await save(notes, root, text, id);
}

async function deleteProjectNote(
  notes: ProjectMemoryNotes,
  root: string,
  note: ProjectMemoryNote,
): Promise<void> {
  const remove = vscode.l10n.t('Delete');
  const answer = await vscode.window.showWarningMessage(
    vscode.l10n.t('Delete this project note?'),
    { modal: true, detail: note.text },
    remove,
  );
  if (answer !== remove || notes.remove(root, note.id)) return;
  await vscode.window.showWarningMessage(vscode.l10n.t('The project note could not be deleted.'));
}

/** The list of saved notes: pick one to change or delete it. */
export async function showProjectNotes(notes: ProjectMemoryNotes, root: string): Promise<void> {
  const items: NoteItem[] = [
    { label: vscode.l10n.t('Add a project note') },
    ...notes.list(root).map((note) => ({
      label: note.text,
      description: new Date(note.createdAt).toLocaleDateString(vscode.env.language),
      note,
    })),
  ];
  const picked = await vscode.window.showQuickPick(items, {
    title: vscode.l10n.t('Project notes'),
    placeHolder: vscode.l10n.t('Pick a note to edit or delete it'),
  });
  if (picked === undefined) return;
  const { note } = picked;
  if (note === undefined) {
    await writeProjectNote(notes, root);
    return;
  }
  const edit = vscode.l10n.t('Edit note');
  const remove = vscode.l10n.t('Delete');
  const action = await vscode.window.showQuickPick([edit, remove], { title: note.text });
  if (action === edit) await writeProjectNote(notes, root, note.text, note.id);
  if (action === remove) await deleteProjectNote(notes, root, note);
}

/**
 * Offers a suggested note. The toast only announces it; the text is shown in a
 * dialog, where VS Code renders it plainly instead of turning parts into links.
 */
export async function offerProjectNote(
  notes: ProjectMemoryNotes,
  root: string,
  text: string,
): Promise<void> {
  const review = vscode.l10n.t('Review');
  const opened = await vscode.window.showInformationMessage(
    vscode.l10n.t('ClawAI suggests a note to remember about this project.'),
    review,
    vscode.l10n.t('Dismiss'),
  );
  if (opened !== review) return;
  const accept = vscode.l10n.t('Save note');
  const edit = vscode.l10n.t('Edit note');
  const answer = await vscode.window.showInformationMessage(
    vscode.l10n.t('Save this note and send it with later runs in this folder?'),
    { modal: true, detail: text },
    accept,
    edit,
  );
  if (answer === accept) await save(notes, root, text);
  if (answer === edit) await writeProjectNote(notes, root, text);
}
