import { zeroRetentionPosture } from '../core/zero-retention-posture';
import { createProjectMemoryStore } from '../sdk/project-memory-store';
import { checkMemoryNoteText } from '../sdk/project-memory-suggest';

import type { ProjectMemoryNote, ProjectMemoryStore } from '../sdk/project-memory.types';
import type { NoteSaveOutcome } from './project-memory-notes.types';

/**
 * The saved notes of each workspace folder.
 *
 * The file is opened again for every operation, so two windows on one folder
 * do not overwrite each other from a stale copy, and every write is read back:
 * the store keeps a failed write in memory only, and the user must not be told
 * that such a note was saved or deleted.
 */
export class ProjectMemoryNotes {
  constructor(
    private readonly stateDirectory: string,
    private readonly zeroRetention: () => boolean = () => zeroRetentionPosture.active(),
  ) {}

  list(root: string): readonly ProjectMemoryNote[] {
    return this.open(root).list();
  }

  /** Saves a new note, or new text for the note `id`. */
  save(root: string, raw: string, id?: number): NoteSaveOutcome {
    const checked = checkMemoryNoteText(raw, this.zeroRetention());
    if (!checked.accepted) return { saved: false, reason: checked.reason };
    const store = this.open(root);
    if (id !== undefined && !store.list().some((note) => note.id === id)) {
      return { saved: false, reason: 'missing' };
    }
    let note: ProjectMemoryNote;
    try {
      note = id === undefined ? store.add(checked.text) : store.replace(id, checked.text);
    } catch {
      // The text and the id were checked above; a size limit is what is left.
      return { saved: false, reason: 'full' };
    }
    const written = this.list(root).some(
      (entry) => entry.id === note.id && entry.text === note.text,
    );
    return written ? { saved: true } : { saved: false, reason: 'not-written' };
  }

  /** True when the note is no longer on disk. */
  remove(root: string, id: number): boolean {
    const store = this.open(root);
    if (store.list().some((note) => note.id === id)) store.remove(id);
    return !this.list(root).some((note) => note.id === id);
  }

  private open(root: string): ProjectMemoryStore {
    return createProjectMemoryStore({
      workspace: root,
      stateDirectory: this.stateDirectory,
      zeroRetention: this.zeroRetention,
    });
  }
}
