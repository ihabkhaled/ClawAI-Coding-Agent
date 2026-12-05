import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { isInside } from './notes-store';
import {
  PROJECT_MEMORY_DIRECTORY_NAME,
  PROJECT_MEMORY_MAX_BYTES,
  PROJECT_MEMORY_MAX_COUNT,
} from './project-memory.constants';

import type {
  ProjectMemoryFile,
  ProjectMemoryNote,
  ProjectMemoryStore,
  ProjectMemoryStoreOptions,
} from './project-memory.types';

const EMPTY: ProjectMemoryFile = { version: 1, nextId: 1, notes: [] };

const ZERO_RETENTION_MESSAGE = 'Project memory is never saved while zero data retention is on.';

/** The file for one workspace: a hash, so the name never spells a path. */
export function projectMemoryFileFor(stateDirectory: string, workspace: string): string {
  const key = createHash('sha256').update(path.resolve(workspace)).digest('hex').slice(0, 32);
  return path.join(stateDirectory, PROJECT_MEMORY_DIRECTORY_NAME, `${key}.json`);
}

function isNote(value: unknown): value is ProjectMemoryNote {
  if (typeof value !== 'object' || value === null) return false;
  const note = value as Record<string, unknown>;
  return (
    Number.isInteger(note.id) && typeof note.text === 'string' && typeof note.createdAt === 'string'
  );
}

/** Whatever the file holds; a missing or corrupt file is no notes at all. */
function readFileNotes(file: string): ProjectMemoryFile {
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
    if (typeof parsed !== 'object' || parsed === null) return EMPTY;
    const { notes, nextId } = parsed as Record<string, unknown>;
    if (!Array.isArray(notes) || !notes.every(isNote)) return EMPTY;
    const highest = notes.reduce((most, note) => Math.max(most, note.id), 0);
    const next = typeof nextId === 'number' && Number.isInteger(nextId) ? nextId : 0;
    return { version: 1, nextId: Math.max(next, highest + 1), notes };
  } catch {
    return EMPTY;
  }
}

function writeFileNotes(file: string, data: ProjectMemoryFile): void {
  try {
    mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const temporary = `${file}.${String(process.pid)}.tmp`;
    writeFileSync(temporary, JSON.stringify(data), { mode: 0o600 });
    renameSync(temporary, file);
  } catch {
    // The note stays in memory: losing it across a restart beats failing the call.
  }
}

/**
 * The accepted project-memory notes of one workspace: kept in memory, and
 * written through to a file under the state directory, never inside the
 * workspace (a note there could be picked up by a commit).
 *
 * `add` and `replace` are the only operations that put new text into the
 * file, so they are the only ones that check zero data retention; `remove`,
 * `clear` and `list` act on what is already saved and are always allowed.
 */
export function createProjectMemoryStore(options: ProjectMemoryStoreOptions): ProjectMemoryStore {
  const file = persistentFile(options);
  let data: ProjectMemoryFile = file === undefined ? EMPTY : readFileNotes(file);

  const save = (next: ProjectMemoryFile): void => {
    if (JSON.stringify(next).length > PROJECT_MEMORY_MAX_BYTES) {
      throw new Error(
        `Project memory is full (${String(PROJECT_MEMORY_MAX_BYTES / 1024)} KB). Remove or replace an older note first.`,
      );
    }
    data = next;
    if (file !== undefined) writeFileNotes(file, next);
  };

  return {
    list: () => data.notes,
    add: (text) => {
      if (options.zeroRetention()) throw new Error(ZERO_RETENTION_MESSAGE);
      if (data.notes.length >= PROJECT_MEMORY_MAX_COUNT) {
        throw new Error(`At most ${String(PROJECT_MEMORY_MAX_COUNT)} notes. Remove one first.`);
      }
      const note: ProjectMemoryNote = {
        id: data.nextId,
        text,
        createdAt: new Date().toISOString(),
      };
      save({ version: 1, nextId: data.nextId + 1, notes: [...data.notes, note] });
      return note;
    },
    replace: (id, text) => {
      if (options.zeroRetention()) throw new Error(ZERO_RETENTION_MESSAGE);
      const found = data.notes.find((note) => note.id === id);
      if (found === undefined) throw new Error(`There is no note ${String(id)}.`);
      const note: ProjectMemoryNote = { ...found, text };
      save({ ...data, notes: data.notes.map((entry) => (entry.id === id ? note : entry)) });
      return note;
    },
    remove: (id) => {
      if (!data.notes.some((note) => note.id === id)) {
        throw new Error(`There is no note ${String(id)}.`);
      }
      save({ ...data, notes: data.notes.filter((note) => note.id !== id) });
    },
    clear: () => {
      // Nothing to clear: do not create a file just to record that.
      if (data.notes.length === 0) return;
      save({ ...data, notes: [] });
    },
  };
}

/** The file to persist to, or undefined when there is none or it would land in the workspace. */
function persistentFile(options: ProjectMemoryStoreOptions): string | undefined {
  if (options.stateDirectory === undefined) return undefined;
  const file = projectMemoryFileFor(options.stateDirectory, options.workspace);
  return isInside(options.workspace, file) ? undefined : file;
}
